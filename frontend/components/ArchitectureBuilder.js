"use client";

import { useMemo } from "react";
import ReactFlow, { Controls, MiniMap, Background } from "reactflow";
import "reactflow/dist/style.css";

export default function ArchitectureBuilder({ architecture, bottlenecks, onArchitectureChange }) {
  const flowNodes = useMemo(
    () =>
      architecture.nodes.map((node) => ({
        id: node.id,
        position: { x: Math.random() * 400, y: Math.random() * 300 },
        data: { label: `${node.type}\n${node.id}` },
        style: {
          border: bottlenecks.includes(node.id) ? "2px solid #ff4d4f" : "1px solid #999",
          borderRadius: 8,
          padding: 10,
          width: 140,
          background: "#fff"
        }
      })),
    [architecture.nodes, bottlenecks]
  );

  const flowEdges = useMemo(
    () => architecture.edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target, label: `w:${edge.weight} | net:${edge.networkLatencyMs ?? 1}ms` })),
    [architecture.edges]
  );

  return (
    <div style={{ height: 460, border: "1px solid #ddd", borderRadius: 12, overflow: "hidden" }}>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        fitView
        onNodesChange={() => onArchitectureChange?.(architecture)}
        onEdgesChange={() => onArchitectureChange?.(architecture)}
      >
        <MiniMap />
        <Controls />
        <Background gap={20} size={1} />
      </ReactFlow>
    </div>
  );
}
