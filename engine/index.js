import { EventEmitter } from "node:events";

export class SimNode {
  constructor({
    id,
    type,
    latencyMs,
    capacityRps,
    failureRatePct = 0,
    queueLimit = 1000,
    metadata = {}
  }) {
    this.id = id;
    this.type = type;
    this.latencyMs = latencyMs;
    this.capacityRps = capacityRps;
    this.failureRatePct = failureRatePct;
    this.queueLimit = queueLimit;
    this.metadata = metadata;
    this.queueDepth = 0;
  }
}

export class SimEdge {
  constructor({ id, source, target, weight = 1, networkLatencyMs = 1 }) {
    this.id = id;
    this.source = source;
    this.target = target;
    this.weight = weight;
    this.networkLatencyMs = networkLatencyMs;
  }
}

const roundRobinState = new Map();

export class Simulation extends EventEmitter {
  constructor({ nodes, edges, entryNodeId, seed = 42, tickMs = 1000, retryPolicy = {} }) {
    super();
    this.nodes = nodes.map((n) => new SimNode(n));
    this.edges = edges.map((e) => new SimEdge(e));
    this.entryNodeId = entryNodeId;
    this.tickMs = tickMs;
    this.currentTick = 0;
    this.running = false;
    this.randomState = seed;
    this.retryPolicy = {
      maxRetries: retryPolicy.maxRetries ?? 2,
      backoffMs: retryPolicy.backoffMs ?? 8,
      retryableNodeTypes: retryPolicy.retryableNodeTypes ?? ["api_server", "database"]
    };

    this.nodeById = new Map(this.nodes.map((n) => [n.id, n]));
    this.outgoing = this.#buildOutgoingMap(this.edges);
  }

  #buildOutgoingMap(edges) {
    const map = new Map();
    for (const edge of edges) {
      const list = map.get(edge.source);
      if (list) {
        list.push(edge);
      } else {
        map.set(edge.source, [edge]);
      }
    }
    return map;
  }

  #deterministicRandom() {
    this.randomState = (1664525 * this.randomState + 1013904223) % 4294967296;
    return this.randomState / 4294967296;
  }

  #queueDelayMs(node, incomingRequests) {
    const serviceRatePerTick = Math.max(1, Math.floor((node.capacityRps * this.tickMs) / 1000));
    const queuedBefore = node.queueDepth;

    const admitted = Math.min(incomingRequests, node.queueLimit);
    const droppedByQueue = Math.max(0, incomingRequests - admitted);

    const backlogAfterArrival = queuedBefore + admitted;
    const servedNow = Math.min(serviceRatePerTick, backlogAfterArrival);
    node.queueDepth = backlogAfterArrival - servedNow;

    return {
      queueDelay: (queuedBefore / serviceRatePerTick) * this.tickMs,
      droppedByQueue,
      servedRequests: servedNow
    };
  }

  #splitTraffic(nodeId, requestCount) {
    const outgoing = this.outgoing.get(nodeId);
    if (!outgoing?.length || requestCount <= 0) return [];

    const lbType = this.nodeById.get(nodeId)?.metadata?.strategy;
    if (lbType === "round_robin") {
      const n = outgoing.length;
      const start = roundRobinState.get(nodeId) ?? 0;
      roundRobinState.set(nodeId, (start + requestCount) % n);

      const base = Math.floor(requestCount / n);
      const remainder = requestCount % n;
      const result = [];
      for (let i = 0; i < n; i += 1) {
        const edge = outgoing[(start + i) % n];
        const amount = base + (i < remainder ? 1 : 0);
        if (amount > 0) result.push({ edge, requestCount: amount });
      }
      return result;
    }

    let remaining = requestCount;
    const totalWeight = outgoing.reduce((sum, e) => sum + e.weight, 0) || 1;
    const result = [];
    for (let i = 0; i < outgoing.length; i += 1) {
      const edge = outgoing[i];
      const isLast = i === outgoing.length - 1;
      const amount = isLast ? remaining : Math.max(0, Math.round(requestCount * (edge.weight / totalWeight)));
      remaining -= amount;
      if (amount > 0) result.push({ edge, requestCount: amount });
    }
    return result;
  }

  #calculateProcessing(node, servedRequests) {
    const overloadedFactor = Math.max(1, servedRequests / Math.max(1, node.capacityRps));
    let computeLatency = node.latencyMs * overloadedFactor;
    let errorRate = node.failureRatePct / 100;

    if (servedRequests > node.capacityRps) {
      computeLatency *= 2;
      errorRate += 0.2;
    }

    return { computeLatency, errorRate };
  }

  #applyRetries(node, failedRequests, errorRate, baseLatency) {
    const retryable = this.retryPolicy.retryableNodeTypes.includes(node.type);
    if (!retryable || failedRequests <= 0) {
      return { recovered: 0, retryLatency: 0, remainingFailures: failedRequests, retriesAttempted: 0 };
    }

    let remaining = failedRequests;
    let recovered = 0;
    let retryLatency = 0;
    let retriesAttempted = 0;

    for (let attempt = 1; attempt <= this.retryPolicy.maxRetries && remaining > 0; attempt += 1) {
      retriesAttempted += remaining;
      const retrySuccessRate = Math.max(0.05, 1 - errorRate - attempt * 0.1);
      const recoveredThisAttempt = Math.floor(remaining * retrySuccessRate);
      recovered += recoveredThisAttempt;
      remaining -= recoveredThisAttempt;
      retryLatency += baseLatency + this.retryPolicy.backoffMs * attempt;
    }

    return {
      recovered,
      retryLatency,
      remainingFailures: remaining,
      retriesAttempted
    };
  }

  #processNode(node, incomingRequests) {
    const queue = this.#queueDelayMs(node, incomingRequests);
    const processing = this.#calculateProcessing(node, queue.servedRequests);

    if (node.type === "cache") {
      const hitRate = node.metadata.hitRate ?? 0.75;
      const hits = Math.floor(queue.servedRequests * hitRate);
      const misses = queue.servedRequests - hits;
      const baseErrors = Math.floor(queue.servedRequests * processing.errorRate) + queue.droppedByQueue;

      return {
        outgoingRequests: misses,
        processedRequests: incomingRequests,
        successfulRequests: queue.servedRequests - baseErrors,
        latency: processing.computeLatency + queue.queueDelay,
        errors: baseErrors,
        retriesRecovered: 0,
        retriesAttempted: 0,
        notes: { cacheHits: hits, cacheMisses: misses, queueDepth: node.queueDepth }
      };
    }

    const randomFailure = this.#deterministicRandom() < processing.errorRate ? 1 : 0;
    const baseErrors = Math.floor(queue.servedRequests * processing.errorRate) + randomFailure + queue.droppedByQueue;
    const retryResult = this.#applyRetries(node, baseErrors, processing.errorRate, processing.computeLatency);

    const totalLatency = processing.computeLatency + queue.queueDelay + retryResult.retryLatency;
    const successful = Math.max(0, queue.servedRequests - baseErrors + retryResult.recovered);

    return {
      outgoingRequests: successful,
      processedRequests: incomingRequests,
      successfulRequests: successful,
      latency: totalLatency,
      errors: retryResult.remainingFailures,
      retriesRecovered: retryResult.recovered,
      retriesAttempted: retryResult.retriesAttempted,
      notes: { queueDepth: node.queueDepth }
    };
  }

  #applyScenario(node, scenario) {
    if (scenario === "cache_failure" && node.type === "cache") {
      node.failureRatePct = 90;
      node.metadata.hitRate = 0;
    }

    if (scenario === "database_overload" && node.type === "database") {
      node.capacityRps = Math.max(1, Math.floor(node.capacityRps * 0.4));
    }
  }

  tick({ inputRps = 100, scenario = "steady" } = {}) {
    this.currentTick += 1;

    const effectiveInput = scenario === "traffic_spike" && this.currentTick % 5 === 0 ? inputRps * 3 : inputRps;

    let currentRequests = new Map([[this.entryNodeId, effectiveInput]]);
    let currentLatencySums = new Map([[this.entryNodeId, 0]]);

    const nodeStats = new Map();
    let processedTotal = 0;
    let errorTotal = 0;
    let latencyTotal = 0;
    let retriesRecoveredTotal = 0;
    let retriesAttemptedTotal = 0;

    // Prevent infinite loops in cyclic graphs while still allowing multi-hop flow.
    const maxHops = Math.max(2, this.nodes.length + 1);

    for (let hop = 0; hop < maxHops && currentRequests.size > 0; hop += 1) {
      const nextRequests = new Map();
      const nextLatencySums = new Map();

      for (const [nodeId, incomingRequests] of currentRequests) {
        if (incomingRequests <= 0) continue;
        const node = this.nodeById.get(nodeId);
        if (!node) continue;

        this.#applyScenario(node, scenario);

        const incomingLatencySum = currentLatencySums.get(nodeId) ?? 0;
        const avgIncomingPathLatency = incomingRequests > 0 ? incomingLatencySum / incomingRequests : 0;

        const processed = this.#processNode(node, incomingRequests);
        processedTotal += processed.processedRequests;
        errorTotal += processed.errors;
        retriesRecoveredTotal += processed.retriesRecovered;
        retriesAttemptedTotal += processed.retriesAttempted;
        latencyTotal += (avgIncomingPathLatency + processed.latency) * processed.processedRequests;

        nodeStats.set(node.id, {
          nodeId: node.id,
          nodeType: node.type,
          incomingRequests,
          processedRequests: processed.processedRequests,
          successfulRequests: processed.successfulRequests,
          errors: processed.errors,
          retriesRecovered: processed.retriesRecovered,
          retriesAttempted: processed.retriesAttempted,
          avgNodeLatency: processed.latency,
          utilization: incomingRequests / Math.max(1, node.capacityRps),
          notes: processed.notes
        });

        const branches = this.#splitTraffic(node.id, processed.outgoingRequests);
        for (const branch of branches) {
          const nextId = branch.edge.target;
          const prevReq = nextRequests.get(nextId) ?? 0;
          const prevLat = nextLatencySums.get(nextId) ?? 0;
          const branchPathLatency = avgIncomingPathLatency + processed.latency + branch.edge.networkLatencyMs;

          nextRequests.set(nextId, prevReq + branch.requestCount);
          nextLatencySums.set(nextId, prevLat + branchPathLatency * branch.requestCount);
        }
      }

      currentRequests = nextRequests;
      currentLatencySums = nextLatencySums;
    }

    const throughput = Math.max(0, processedTotal - errorTotal + retriesRecoveredTotal);
    const errorRate = processedTotal === 0 ? 0 : errorTotal / processedTotal;
    const avgLatency = processedTotal === 0 ? 0 : latencyTotal / processedTotal;

    const bottlenecks = [...nodeStats.values()]
      .filter((s) => s.utilization > 1 || (s.notes?.queueDepth ?? 0) > 0)
      .sort((a, b) => (b.notes?.queueDepth ?? 0) - (a.notes?.queueDepth ?? 0) || b.utilization - a.utilization)
      .slice(0, 3)
      .map((s) => s.nodeId);

    const payload = {
      tick: this.currentTick,
      scenario,
      metrics: {
        throughput,
        errorRate,
        avgLatency,
        retriesRecovered: retriesRecoveredTotal,
        retriesAttempted: retriesAttemptedTotal
      },
      nodeStats: [...nodeStats.values()],
      bottlenecks,
      timestamp: new Date().toISOString()
    };

    this.emit("tick", payload);
    return payload;
  }
}
