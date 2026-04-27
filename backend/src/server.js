import express from "express";
import cors from "cors";
import http from "node:http";
import { Server } from "socket.io";
import { Simulation } from "@system-simulator/engine";
import architecture from "../../examples/sample-architecture.json" with { type: "json" };

const app = express();
app.use(cors());
app.use(express.json());

let simulator = null;
let simulationTimer = null;

const defaultConfig = {
  inputRps: 200,
  tickMs: 1000,
  scenario: "steady"
};

function createSimulator(arch) {
  return new Simulation({
    nodes: arch.nodes,
    edges: arch.edges,
    entryNodeId: arch.entryNodeId,
    seed: 123,
    tickMs: defaultConfig.tickMs
  });
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/architecture", (req, res) => {
  const arch = req.body;
  simulator = createSimulator(arch);
  res.json({ message: "Architecture loaded" });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

function stopLoop() {
  if (simulationTimer) {
    clearInterval(simulationTimer);
    simulationTimer = null;
  }
}

io.on("connection", (socket) => {
  socket.emit("state", { running: Boolean(simulationTimer) });

  socket.on("simulation:start", (config = {}) => {
    stopLoop();
    const mergedConfig = { ...defaultConfig, ...config };
    simulator = simulator ?? createSimulator(architecture);

    simulationTimer = setInterval(() => {
      const update = simulator.tick({
        inputRps: mergedConfig.inputRps,
        scenario: mergedConfig.scenario
      });
      io.emit("simulation:update", update);
    }, mergedConfig.tickMs);

    io.emit("state", { running: true, config: mergedConfig });
  });

  socket.on("simulation:stop", () => {
    stopLoop();
    io.emit("state", { running: false });
  });

  socket.on("disconnect", () => {
    if (io.sockets.sockets.size === 0) {
      stopLoop();
    }
  });
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Backend listening on port ${PORT}`);
});
