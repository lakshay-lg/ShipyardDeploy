# Shipyard Deploy

Shipyard Deploy is a Vercel-style deployment platform that takes a GitHub repository URL, builds it, and serves a preview URL per deployment.

## Demo

![App demo screenshot](./assets/demo.png)

## What it does today

- Accepts deployments via `POST /deploy` with a Git URL.
- Clones the repository, runs `npm install`, then `npm run build`.
- Detects build output in `dist`, `build`, or `out`.
- Stores artifacts locally under `data/artifacts/<projectId>`.
- Serves each deployment via host-based routing: `http://<projectId>.localhost:3001`.
- Streams live deployment logs over WebSocket.
- Persists deployments and logs in SQLite.
- Provides a browser dashboard at `http://localhost:3000`.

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

## Why this project matters

This project demonstrates end-to-end platform engineering: API orchestration, build automation, artifact hosting, reverse-proxy routing, realtime observability, and persistence.
