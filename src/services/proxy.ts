import fs from "node:fs/promises";
import path from "node:path";
import express, { type Request, type Response } from "express";
import { config } from "../config.js";

export function createProxyApp(): express.Express {
  const app = express();

  app.use(async (req, res) => {
    const projectId = resolveProjectId(req);
    if (!projectId) {
      res.status(400).json({
        error:
          "Missing project subdomain. Use host like <projectId>.localhost or provide x-project-id header.",
      });
      return;
    }

    await serveFromProject(projectId, req, res);
  });

  return app;
}

function resolveProjectId(req: Request): string | undefined {
  const explicit = req.header("x-project-id");
  if (explicit) {
    return explicit;
  }

  const hostHeader = req.headers.host;
  if (!hostHeader) {
    return undefined;
  }

  const host = hostHeader.split(":")[0].toLowerCase();
  if (!host.endsWith(".localhost")) {
    return undefined;
  }

  const parts = host.split(".");
  if (parts.length < 2) {
    return undefined;
  }

  return parts[0];
}

async function serveFromProject(
  projectId: string,
  req: Request,
  res: Response,
): Promise<void> {
  const projectRoot = path.resolve(config.artifactsRoot, projectId);

  try {
    const projectStat = await fs.stat(projectRoot);
    if (!projectStat.isDirectory()) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
  } catch {
    res.status(404).json({ error: "Project not found." });
    return;
  }

  for (const candidatePath of candidatePaths(req.path)) {
    const fullPath = path.resolve(projectRoot, `.${candidatePath}`);
    if (!fullPath.startsWith(projectRoot)) {
      res.status(400).json({ error: "Invalid path." });
      return;
    }

    try {
      const fileStat = await fs.stat(fullPath);
      if (fileStat.isFile()) {
        res.sendFile(fullPath);
        return;
      }
    } catch {
      // Try next candidate.
    }
  }

  if (hasFileExtension(req.path)) {
    res.status(404).json({ error: "Asset not found." });
    return;
  }

  const indexPath = path.join(projectRoot, "index.html");
  try {
    await fs.access(indexPath);
    res.sendFile(indexPath);
  } catch {
    res.status(404).json({ error: "index.html not found for project." });
  }
}

function candidatePaths(requestPath: string): string[] {
  const normalized = requestPath === "/" ? "/index.html" : requestPath;
  const candidates = [normalized];
  const segments = normalized.split("/").filter(Boolean);

  if (segments.length > 1) {
    candidates.push(`/${segments.slice(1).join("/")}`);
  }

  return candidates;
}

function hasFileExtension(requestPath: string): boolean {
  const lastSegment = requestPath.split("/").filter(Boolean).at(-1);
  return lastSegment?.includes(".") ?? false;
}
