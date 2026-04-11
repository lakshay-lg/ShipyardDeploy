import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Deployment } from "../types.js";
import { config } from "../config.js";
import type { LogBus } from "./log-bus.js";

interface BuildResult {
  outputPath: string;
}

export async function runBuild(
  deployment: Deployment,
  logBus: LogBus,
): Promise<BuildResult> {
  validateGitUrl(deployment.gitUrl);

  const workDir = path.join(config.workRoot, deployment.id);
  const repoDir = path.join(workDir, "repo");
  const outputDir = path.join(config.artifactsRoot, deployment.projectId);

  await fs.rm(workDir, { recursive: true, force: true });
  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(workDir, { recursive: true });

  await publish(logBus, deployment.id, `Cloning ${deployment.gitUrl}`);
  await runCommand(
    "git",
    ["clone", "--depth", "1", deployment.gitUrl, repoDir],
    process.cwd(),
    deployment.id,
    logBus,
  );

  await publish(logBus, deployment.id, "Installing dependencies");
  const packageJsonPath = path.join(repoDir, "package.json");
  try {
    await fs.access(packageJsonPath);
  } catch {
    throw new Error(
      "Repository does not contain package.json. Only Node-based static projects are supported in this MVP.",
    );
  }
  await runCommand(
    "npm",
    ["--prefix", repoDir, "install"],
    process.cwd(),
    deployment.id,
    logBus,
  );

  await publish(logBus, deployment.id, "Running build");
  await runCommand(
    "npm",
    ["--prefix", repoDir, "run", "build"],
    process.cwd(),
    deployment.id,
    logBus,
  );

  const detectedBuildDir = await findBuildDir(repoDir);
  await publish(logBus, deployment.id, `Found build output: ${detectedBuildDir}`);

  await fs.mkdir(config.artifactsRoot, { recursive: true });
  await fs.cp(detectedBuildDir, outputDir, { recursive: true });
  await publish(logBus, deployment.id, `Artifacts copied to ${outputDir}`);

  await fs.rm(workDir, { recursive: true, force: true });

  return { outputPath: outputDir };
}

async function findBuildDir(repoDir: string): Promise<string> {
  for (const candidate of config.buildOutputCandidates) {
    const fullPath = path.join(repoDir, candidate);
    try {
      const stat = await fs.stat(fullPath);
      if (stat.isDirectory()) {
        return fullPath;
      }
    } catch {
      // Try next candidate.
    }
  }

  throw new Error(
    `Build completed but no output directory found. Checked: ${config.buildOutputCandidates.join(", ")}`,
  );
}

function runCommand(
  cmd: string,
  args: string[],
  cwd: string,
  deploymentId: string,
  logBus: LogBus,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });

    child.stdout.on("data", (chunk) => {
      void publish(logBus, deploymentId, chunk.toString().trimEnd());
    });

    child.stderr.on("data", (chunk) => {
      void publish(logBus, deploymentId, chunk.toString().trimEnd());
    });

    child.on("error", reject);

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${cmd} ${args.join(" ")} failed with exit code ${code}`));
    });
  });
}

async function publish(
  logBus: LogBus,
  deploymentId: string,
  line: string,
): Promise<void> {
  if (!line) {
    return;
  }

  await logBus.publish(deploymentId, line);
}

function validateGitUrl(gitUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(gitUrl);
  } catch {
    throw new Error("Invalid gitUrl. Must be a valid URL.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only http(s) git URLs are allowed.");
  }
}
