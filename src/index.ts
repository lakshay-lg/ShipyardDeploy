import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import cors from "cors";
import express from "express";
import { WebSocketServer } from "ws";
import { nanoid } from "nanoid";
import { z } from "zod";
import { config } from "./config.js";
import type { DeployRequest, Deployment } from "./types.js";
import { DeploymentStore } from "./store/deployments.js";
import { LogBus } from "./services/log-bus.js";
import { runBuild } from "./services/builder.js";
import { createProxyApp } from "./services/proxy.js";

const deployRequestSchema = z.object({
  gitUrl: z.string().url(),
});

let buildQueue = Promise.resolve();

await fs.mkdir(config.workRoot, { recursive: true });
await fs.mkdir(config.artifactsRoot, { recursive: true });
const deployments = new DeploymentStore(config.dbPath);
const logBus = new LogBus(config.redisUrl);
await logBus.connect();

const api = express();
api.use(cors());
api.use(express.json());
api.use(express.static(path.join(process.cwd(), "public")));

api.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    orchestratorPort: config.orchestratorPort,
    proxyPort: config.proxyPort,
  });
});

api.post("/deploy", async (req, res) => {
  const parseResult = deployRequestSchema.safeParse(req.body as DeployRequest);
  if (!parseResult.success) {
    res.status(400).json({
      error: "Invalid body. Expected { gitUrl: string }.",
      details: parseResult.error.issues,
    });
    return;
  }

  const deploymentId = nanoid(12);
  const projectId = nanoid(10).toLowerCase();
  const now = new Date().toISOString();

  const deployment: Deployment = {
    id: deploymentId,
    projectId,
    gitUrl: parseResult.data.gitUrl,
    status: "QUEUED",
    createdAt: now,
    updatedAt: now,
    outputPath: "",
    logs: [],
  };

  deployments.create(deployment);
  await logBus.registerDeployment(deploymentId);
  logBus.subscribe(deploymentId, (line) => {
    deployments.appendLog(deploymentId, line);
  });
  queueBuild(deploymentId);

  res.status(202).json({
    deploymentId,
    projectId,
    status: "QUEUED",
    logsWebSocketUrl: `ws://localhost:${config.orchestratorPort}/logs?deploymentId=${deploymentId}`,
    previewUrl: `http://${projectId}.localhost:${config.proxyPort}`,
  });
});

api.get("/deployments", (_req, res) => {
  res.json({ deployments: deployments.list() });
});

api.get("/deployments/:id", (req, res) => {
  const deployment = deployments.get(req.params.id);
  if (!deployment) {
    res.status(404).json({ error: "Deployment not found." });
    return;
  }

  res.json(deployment);
});

const apiServer = http.createServer(api);
const wss = new WebSocketServer({
  server: apiServer,
  path: "/logs",
});

wss.on("connection", (socket, req) => {
  const url = new URL(req.url ?? "", `http://${req.headers.host ?? "localhost"}`);
  const deploymentId = url.searchParams.get("deploymentId");
  if (!deploymentId) {
    socket.send(JSON.stringify({ error: "deploymentId query param required" }));
    socket.close();
    return;
  }

  const deployment = deployments.get(deploymentId);
  if (!deployment) {
    socket.send(JSON.stringify({ error: "Deployment not found" }));
    socket.close();
    return;
  }

  for (const line of deployment.logs) {
    socket.send(line);
  }

  const unsubscribe = logBus.subscribe(deploymentId, (line) => {
    socket.send(line);
  });

  socket.on("close", unsubscribe);
});

apiServer.listen(config.orchestratorPort, () => {
  // eslint-disable-next-line no-console
  console.log(`Orchestrator listening on http://localhost:${config.orchestratorPort}`);
});

const proxyApp = createProxyApp();
proxyApp.listen(config.proxyPort, () => {
  // eslint-disable-next-line no-console
  console.log(`Proxy listening on http://localhost:${config.proxyPort}`);
});

function queueBuild(deploymentId: string): void {
  buildQueue = buildQueue
    .then(async () => {
      const deployment = deployments.get(deploymentId);
      if (!deployment) {
        return;
      }

      deployments.updateStatus(deploymentId, "BUILDING");
      await logBus.publish(deploymentId, "Build started.");

      const result = await runBuild(deployment, logBus);

      deployments.setOutputPath(deploymentId, result.outputPath);
      deployments.updateStatus(deploymentId, "READY");
      await logBus.publish(
        deploymentId,
        `Build completed. Preview: http://${deployment.projectId}.localhost:${config.proxyPort}`,
      );
    })
    .catch(async (error: unknown) => {
      const deployment = deployments.get(deploymentId);
      const message =
        error instanceof Error ? error.message : "Unknown build failure.";
      deployments.updateStatus(deploymentId, "FAIL", message);

      if (deployment) {
        await logBus.publish(deploymentId, `Build failed: ${message}`);
      }
    });
}
