"use client";

import { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import ArchitectureBuilder from "../components/ArchitectureBuilder";
import SimulationDashboard from "../components/SimulationDashboard";
import { presetArchitecture, scenarioOptions } from "../lib/presets";

const socket = io(process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000", {
  autoConnect: true
});

export default function HomePage() {
  const [architecture, setArchitecture] = useState(presetArchitecture);
  const [inputRps, setInputRps] = useState(200);
  const [scenario, setScenario] = useState("steady");
  const [timeline, setTimeline] = useState([]);
  const [latest, setLatest] = useState(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    socket.on("simulation:update", (payload) => {
      setLatest(payload);
      setTimeline((prev) => [
        ...prev.slice(-39),
        {
          tick: payload.tick,
          latency: Number(payload.metrics.avgLatency.toFixed(2)),
          throughput: payload.metrics.throughput,
          errorRatePct: Number((payload.metrics.errorRate * 100).toFixed(2))
        }
      ]);
    });

    socket.on("state", (state) => {
      setRunning(Boolean(state.running));
    });

    return () => {
      socket.off("simulation:update");
      socket.off("state");
    };
  }, []);

  const architectureJson = useMemo(() => JSON.stringify(architecture, null, 2), [architecture]);

  const saveArchitecture = async () => {
    await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000"}/architecture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: architectureJson
    });
  };

  return (
    <main style={{ padding: 20, display: "grid", gap: 16 }}>
      <h1>System Design Simulator</h1>
      <p>Build architecture graphs, then simulate latency, throughput, overload, and failures in real-time.</p>

      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <label>
          Input RPS:
          <input type="number" min={1} value={inputRps} onChange={(e) => setInputRps(Number(e.target.value))} />
        </label>
        <label>
          Scenario:
          <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
            {scenarioOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={saveArchitecture}>Save Architecture</button>
        <button
          onClick={() => socket.emit("simulation:start", { inputRps, scenario, tickMs: 1000 })}
          style={{ background: "#1677ff", color: "white" }}
        >
          Start Simulation
        </button>
        <button onClick={() => socket.emit("simulation:stop")} disabled={!running}>
          Stop
        </button>
      </div>

      <ArchitectureBuilder
        architecture={architecture}
        bottlenecks={latest?.bottlenecks ?? []}
        onArchitectureChange={setArchitecture}
      />

      <SimulationDashboard timeline={timeline} latest={latest} />

      <details>
        <summary>Architecture JSON</summary>
        <pre style={{ background: "#111", color: "#0f0", padding: 12, borderRadius: 8 }}>{architectureJson}</pre>
      </details>
    </main>
  );
}
