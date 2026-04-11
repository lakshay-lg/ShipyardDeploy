export type DeploymentStatus =
  | "QUEUED"
  | "BUILDING"
  | "READY"
  | "FAIL";

export interface Deployment {
  id: string;
  projectId: string;
  gitUrl: string;
  status: DeploymentStatus;
  createdAt: string;
  updatedAt: string;
  outputPath: string;
  logs: string[];
  error?: string;
}

export interface DeployRequest {
  gitUrl: string;
}
