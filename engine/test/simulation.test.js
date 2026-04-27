import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../index.js";

function createBaseTopology(overrides = {}) {
  return {
    entryNodeId: "lb",
    nodes: [
      { id: "lb", type: "load_balancer", latencyMs: 5, capacityRps: 1000, queueLimit: 1000, failureRatePct: 0, metadata: { strategy: "round_robin" } },
      { id: "api", type: "api_server", latencyMs: 20, capacityRps: 1000, queueLimit: 1000, failureRatePct: 0 }
    ],
    edges: [{ id: "e1", source: "lb", target: "api", weight: 1, networkLatencyMs: 1 }],
    ...overrides
  };
}

test("simulation is deterministic for same seed and inputs", () => {
  const topology = createBaseTopology();
  const a = new Simulation({ ...topology, seed: 123 });
  const b = new Simulation({ ...topology, seed: 123 });

  const outputA = [a.tick({ inputRps: 250 }), a.tick({ inputRps: 250, scenario: "traffic_spike" })];
  const outputB = [b.tick({ inputRps: 250 }), b.tick({ inputRps: 250, scenario: "traffic_spike" })];

  for (let i = 0; i < outputA.length; i += 1) {
    assert.deepEqual(outputA[i].metrics, outputB[i].metrics);
    assert.deepEqual(outputA[i].bottlenecks, outputB[i].bottlenecks);
    assert.equal(outputA[i].nodeStats.length, outputB[i].nodeStats.length);
  }
});

test("queueing increases latency across ticks under sustained overload", () => {
  const sim = new Simulation({
    entryNodeId: "api",
    nodes: [{ id: "api", type: "api_server", latencyMs: 10, capacityRps: 100, queueLimit: 10000, failureRatePct: 0 }],
    edges: [],
    seed: 1,
    tickMs: 1000
  });

  const tick1 = sim.tick({ inputRps: 500 });
  const tick2 = sim.tick({ inputRps: 500 });

  assert.ok(tick1.nodeStats[0].notes.queueDepth > 0, "expected backlog after first overload tick");
  assert.ok(tick2.metrics.avgLatency > tick1.metrics.avgLatency, "latency should rise with accumulated queue delay");
});

test("network latency on edges contributes to end-to-end latency", () => {
  const base = createBaseTopology();
  const noNetworkDelay = new Simulation({
    ...base,
    edges: [{ id: "e1", source: "lb", target: "api", weight: 1, networkLatencyMs: 0 }],
    seed: 7
  });

  const withNetworkDelay = new Simulation({
    ...base,
    edges: [{ id: "e1", source: "lb", target: "api", weight: 1, networkLatencyMs: 25 }],
    seed: 7
  });

  const fast = noNetworkDelay.tick({ inputRps: 400 });
  const slow = withNetworkDelay.tick({ inputRps: 400 });

  assert.ok(slow.metrics.avgLatency > fast.metrics.avgLatency, "edge latency should increase average latency");
});

test("retry logic recovers a portion of failed requests", () => {
  const sim = new Simulation({
    entryNodeId: "db",
    nodes: [{ id: "db", type: "database", latencyMs: 15, capacityRps: 1000, queueLimit: 1000, failureRatePct: 100 }],
    edges: [],
    retryPolicy: { maxRetries: 3, backoffMs: 5, retryableNodeTypes: ["database"] },
    seed: 99
  });

  const tick = sim.tick({ inputRps: 200 });

  assert.ok(tick.metrics.retriesAttempted > 0, "expected retries to be attempted");
  assert.ok(tick.metrics.retriesRecovered > 0, "expected some requests to recover via retries");
  assert.ok(tick.metrics.errorRate < 1, "retries should reduce terminal error rate");
});
