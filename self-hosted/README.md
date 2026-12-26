# Bharath Reports — self-hosted rebuild

Mobile-first personal/family health records. This branch prepares a **synthetic-only** application for the registered Bharath Reports VPS. It is not a deployed or real-data-ready release.

## Start here

Current continuation: **2026-09-07, Wave 8**, in `Project Blue Arrow/self-hosted/`.
Read [STATUS.md](docs/self-hosting/STATUS.md) first. The sibling self-hosted Git worktree is preserved; this writable copy contains the latest changes. Run npm commands from this directory, with API commands from `api/`.

- [Execution plan and launch gates](docs/self-hosting/PLAN.md)
- [Shared API contract](docs/self-hosting/API-CONTRACT.md)
- [Backend implementation notes](docs/self-hosting/BACKEND.md) — produced by backend worker
- [Frontend implementation notes](docs/self-hosting/FRONTEND.md) — produced by frontend worker
- [Operations runbook](docs/self-hosting/OPERATIONS.md) — produced by operations worker
- [Current lead handoff](docs/self-hosting/STATUS.md)

**Architecture:** Nginx → Next.js + dedicated project-owned Fastify API → private PostgreSQL. No Vercel or Supabase, including self-hosted Supabase. SMS delivery and encrypted off-host backup storage are separate external dependencies, not cloud app hosting.

Implemented: invite/OTP prototype, self profile, editable reports, transient photo/PDF extraction with review, family links, glucose/HbA1c and blood-pressure logs, history, search, JSON export, English/Telugu/Kannada, and monthly Free/Plus entitlements. Prices are unset and checkout is disabled. Family medical access, erasure, recovery, provider activation and real-data operations remain launch gates. No diagnostic/medical advice features.

## Observe the workers

From this directory:

```sh
node tools/agents/run.mjs serve
```

Open **http://127.0.0.1:4310**. The board shows model, state, latest tool activity, live logs, and the worker's latest report. A report may be intermediate while status is `running`. `awaiting-review` is NOT acceptance, and a failed task is never silently relabelled done.

Raw events, provider errors and supervisor diagnostics are local under `.agent-runs/<task-id>/` and gitignored. Do not publish them; source code may be present. The board binds localhost and serves no raw events or arbitrary project files. Stop a foreground board with Ctrl+C. Background workers have a 20-minute wall-time budget; do not assume they continue after process exit/session shutdown. This is a local process runner, not a security sandbox or hosted continuous agent service.

Task launch (Astra-reviewed brief and path ownership required):

```sh
node tools/agents/run.mjs start unique-task-id deepseek-v4-flash docs/self-hosting/briefs/task.md implement
```

The runner uses the existing local Pi installation and its OpenCode Go authentication without copying or printing credentials. Allowed models: `deepseek-v4-flash`, `glm-5.3-flash`, `muse-spark-1.3-contributor`. `audit` mode has read-only tools; `implement` permits file/command tools. `PI_WORKER_CLI` can point to another installed Pi CLI entrypoint.

## Repository preservation

Branch `feat/self-hosted-vps` begins at pre-cloud commit `7699a0a`. The original dirty reference tree at `C:/Users/risky/Documents/Project Blue Arrow` and all existing branches remain intact. Reusable product ideas/brand may be retained; old database clients/auth/runtime cannot be merged into this runtime.

Legacy root `HANDOVER.md`, `PROJECT.md`, `build/`, `worker/`, `db/`, `drizzle/`, `examples/`, old `scripts/`, and Vite/Drizzle configs are historical baseline reference only, not a deployment instruction. Only the new active package scripts and `ops/self-hosted/` runbook apply. The live coming-soon website is not replaced until explicit cutover approval.

## Deployment block

The SSH auth gate and skill diagnostics could not reach `bharathreports` on 2026-09-06. No server inspection or mutation has succeeded in this session. Do not treat dated capacity/port notes as live facts. Restore SSH access, inspect the shared host, then approve isolated staging before deployment.

See the [open-core licensing policy](LICENSING.md) for Apache-2.0, AGPL-3.0-only and source-available components, commercial licensing, and third-party attribution.
