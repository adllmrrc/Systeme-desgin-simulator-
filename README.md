# System Design Simulator

Interactive fullstack playground for designing distributed systems and simulating request behavior in real time.

## Monorepo Structure

```text
system-simulator/
  frontend/  # Next.js + React Flow + Recharts dashboard
  backend/   # Express + Socket.io simulation orchestrator
  engine/    # Pure deterministic event-driven simulation logic
  examples/  # Preset architecture JSON
```

## Features

- Visual architecture builder for load balancer, API, cache, database nodes.
- Deterministic event-driven simulation loop with per-node latency/capacity/failure, queueing delay, and retry behavior.
- Real-time WebSocket streaming of throughput, latency, error rate, and bottlenecks.
- Prebuilt scenarios: steady, traffic spike, cache failure, database overload.
- Cache hit/miss behavior, network latency on edges, and round-robin load balancing.

## Local Run

1. Install dependencies:

```bash
npm install
```

2. Run backend + frontend together:

```bash
npm run dev
```

- Frontend: http://localhost:3000
- Backend: http://localhost:4000

3. Optional validation:

```bash
npm run check
```

## Example Architecture JSON

See `examples/sample-architecture.json`.
