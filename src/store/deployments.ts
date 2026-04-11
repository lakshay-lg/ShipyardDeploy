import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { Deployment, DeploymentStatus } from "../types.js";

interface DeploymentRow {
  id: string;
  project_id: string;
  git_url: string;
  status: DeploymentStatus;
  created_at: string;
  updated_at: string;
  output_path: string;
  error: string | null;
}

interface DeploymentLogRow {
  line: string;
}

export class DeploymentStore {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.initializeSchema();
  }

  create(deployment: Deployment): Deployment {
    const statement = this.db.prepare(
      `
      INSERT INTO deployments (
        id, project_id, git_url, status, created_at, updated_at, output_path, error
      ) VALUES (
        @id, @project_id, @git_url, @status, @created_at, @updated_at, @output_path, @error
      )
      `,
    );

    statement.run({
      id: deployment.id,
      project_id: deployment.projectId,
      git_url: deployment.gitUrl,
      status: deployment.status,
      created_at: deployment.createdAt,
      updated_at: deployment.updatedAt,
      output_path: deployment.outputPath,
      error: deployment.error ?? null,
    });

    return deployment;
  }

  get(id: string): Deployment | undefined {
    const row = this.db
      .prepare(`SELECT * FROM deployments WHERE id = ?`)
      .get(id) as DeploymentRow | undefined;
    if (!row) {
      return undefined;
    }

    return this.rowToDeployment(row);
  }

  updateStatus(id: string, status: DeploymentStatus, error?: string): void {
    this.db
      .prepare(
        `
        UPDATE deployments
        SET status = @status, updated_at = @updated_at, error = @error
        WHERE id = @id
        `,
      )
      .run({
        id,
        status,
        updated_at: new Date().toISOString(),
        error: error ?? null,
      });
  }

  setOutputPath(id: string, outputPath: string): void {
    this.db
      .prepare(
        `
        UPDATE deployments
        SET output_path = @output_path, updated_at = @updated_at
        WHERE id = @id
        `,
      )
      .run({
        id,
        output_path: outputPath,
        updated_at: new Date().toISOString(),
      });
  }

  appendLog(id: string, line: string): void {
    this.db
      .prepare(
        `
        INSERT INTO deployment_logs (deployment_id, line, created_at)
        VALUES (@deployment_id, @line, @created_at)
        `,
      )
      .run({
        deployment_id: id,
        line,
        created_at: new Date().toISOString(),
      });
  }

  list(): Deployment[] {
    const rows = this.db
      .prepare(`SELECT * FROM deployments ORDER BY created_at DESC`)
      .all() as DeploymentRow[];

    return rows.map((row) => this.rowToDeployment(row));
  }

  private rowToDeployment(row: DeploymentRow): Deployment {
    const logs = this.db
      .prepare(
        `
        SELECT line
        FROM deployment_logs
        WHERE deployment_id = ?
        ORDER BY id ASC
        `,
      )
      .all(row.id) as DeploymentLogRow[];

    return {
      id: row.id,
      projectId: row.project_id,
      gitUrl: row.git_url,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      outputPath: row.output_path,
      logs: logs.map((entry) => entry.line),
      error: row.error ?? undefined,
    };
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS deployments (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        git_url TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        output_path TEXT NOT NULL,
        error TEXT
      );

      CREATE TABLE IF NOT EXISTS deployment_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        deployment_id TEXT NOT NULL,
        line TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (deployment_id) REFERENCES deployments(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_deployment_logs_deployment_id
      ON deployment_logs(deployment_id);
    `);
  }
}
