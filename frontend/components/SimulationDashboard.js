"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";

export default function SimulationDashboard({ timeline, latest }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
      <div style={{ border: "1px solid #ddd", borderRadius: 12, padding: 12 }}>
        <h3>Live Metrics</h3>
        <p>Avg Latency: {latest?.metrics?.avgLatency?.toFixed(2) ?? "-"} ms</p>
        <p>Throughput: {latest?.metrics?.throughput?.toFixed(0) ?? "-"} req/tick</p>
        <p>Error Rate: {latest ? `${(latest.metrics.errorRate * 100).toFixed(2)}%` : "-"}</p>
        <p>Retries Recovered: {latest?.metrics?.retriesRecovered ?? "-"}</p>
        <p>Bottlenecks: {latest?.bottlenecks?.join(", ") || "None"}</p>
      </div>
      <div style={{ height: 260, border: "1px solid #ddd", borderRadius: 12, padding: 12 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={timeline}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="tick" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="latency" stroke="#1677ff" name="Avg Latency(ms)" dot={false} />
            <Line type="monotone" dataKey="throughput" stroke="#52c41a" name="Throughput" dot={false} />
            <Line type="monotone" dataKey="errorRatePct" stroke="#ff4d4f" name="Error Rate(%)" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
