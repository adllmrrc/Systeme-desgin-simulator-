export const presetArchitecture = {
  entryNodeId: "lb-1",
  nodes: [
    { id: "lb-1", type: "load_balancer", latencyMs: 5, capacityRps: 1200, queueLimit: 500, failureRatePct: 0.5, metadata: { strategy: "round_robin" } },
    { id: "api-1", type: "api_server", latencyMs: 25, capacityRps: 450, queueLimit: 900, failureRatePct: 1.2 },
    { id: "api-2", type: "api_server", latencyMs: 22, capacityRps: 430, queueLimit: 900, failureRatePct: 1.0 },
    { id: "cache-1", type: "cache", latencyMs: 4, capacityRps: 2000, queueLimit: 1500, failureRatePct: 0.2, metadata: { hitRate: 0.82 } },
    { id: "db-1", type: "database", latencyMs: 40, capacityRps: 300, queueLimit: 1800, failureRatePct: 0.8 }
  ],
  edges: [
    { id: "e1", source: "lb-1", target: "api-1", weight: 1, networkLatencyMs: 2 },
    { id: "e2", source: "lb-1", target: "api-2", weight: 1, networkLatencyMs: 2 },
    { id: "e3", source: "api-1", target: "cache-1", weight: 1, networkLatencyMs: 1 },
    { id: "e4", source: "api-2", target: "cache-1", weight: 1, networkLatencyMs: 1 },
    { id: "e5", source: "cache-1", target: "db-1", weight: 1, networkLatencyMs: 4 }
  ]
};

export const scenarioOptions = [
  { label: "Steady", value: "steady" },
  { label: "Traffic Spike", value: "traffic_spike" },
  { label: "Cache Failure", value: "cache_failure" },
  { label: "Database Overload", value: "database_overload" }
];
