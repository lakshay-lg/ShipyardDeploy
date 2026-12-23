# Shipyard Deploy

Turn a Git repository into a local preview URL. Shipyard builds a static site, streams logs to a dashboard and routes requests to the right build using the hostname.

> [!IMPORTANT]
> Run this locally with repositories you trust. The build process runs install and build scripts directly on your machine. Container isolation is on the roadmap.

[Run locally](#local-development) · [Deploy a repository](#deploy-a-repo) · [Limitations](#current-limitations)

## From Git URL to preview

| Stage | How it works |
| --- | --- |
| Submit | Send a Git URL to `POST /deploy`. Use the returned `projectId` to follow that deployment. |
| Build | The builder clones the repository, runs `npm install` and `npm run build`, then checks for `dist`, `build` or `out`. |
| Observe | The dashboard receives logs over WebSockets. SQLite stores deployment records and logs for later inspection. |
| Serve | The proxy maps `<projectId>.localhost:3001` to files under `data/artifacts/<projectId>`. Each deployment has its own URL. |

## Demo

![App demo screenshot](./assets/demo.png)

## Tech stack

- Node.js + TypeScript
- Express
- WebSocket (`ws`)
- SQLite (`better-sqlite3`)
- Optional Redis Pub/Sub transport for logs

## Local development

```bash
npm install
npm run dev
```

Services:

- Orchestrator + dashboard: `http://localhost:3000`
- Preview proxy: `http://localhost:3001`

## Deploy a repo

```bash
curl -sS -X POST http://localhost:3000/deploy \
  -H 'Content-Type: application/json' \
  -d '{"gitUrl":"https://github.com/justboil/admin-one-vue-tailwind.git"}'
```

Use the returned `projectId` at:

`http://<projectId>.localhost:3001`

## Current limitations

- Builder currently runs on the host process (not container-isolated).
- Focused on Node-based static projects.
- Local artifact storage only.
- No deployment delete API yet.

## Future scale roadmap

### Phase 1: Production-safe execution

- Run builds in Docker with CPU/memory/time limits.
- Enforce stronger repository validation and sandboxing.

### Phase 2: Cloud storage and routing

- Move artifacts to S3-compatible object storage.
- Add Caddy/Nginx-based wildcard domain routing and TLS.
- Support custom domains with verification.

### Phase 3: GitHub-native workflow

- GitHub App integration for repo install and permissions.
- Trigger deployments from GitHub webhooks (push/PR).
- Commit status checks and deployment previews on pull requests.

### Phase 4: Reliability and scale

- Queue workers and horizontal scaling for concurrent builds.
- Retry and dead-letter flows.
- Metrics, tracing, and alerting for deployment SLOs.
