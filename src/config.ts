import path from "node:path";
import dotenv from "dotenv";

dotenv.config();

const rootDir = process.cwd();

export const config = {
  orchestratorPort: Number(process.env.ORCHESTRATOR_PORT ?? 3000),
  proxyPort: Number(process.env.PROXY_PORT ?? 3001),
  artifactsRoot: path.resolve(
    process.env.ARTIFACTS_ROOT ?? path.join(rootDir, "data", "artifacts"),
  ),
  workRoot: path.resolve(
    process.env.WORK_ROOT ?? path.join(rootDir, "data", "work"),
  ),
  dbPath: path.resolve(
    process.env.DB_PATH ?? path.join(rootDir, "data", "mini-vercel.db"),
  ),
  redisUrl: process.env.REDIS_URL,
  buildOutputCandidates: ["dist", "build", "out"],
};
