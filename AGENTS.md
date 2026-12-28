# Project Blue Arrow — Agent Guide (Bharath Reports)

Family health-records web app. This file is for any coding agent (OpenHands or
otherwise) working in this repository. It is intentionally tool-agnostic: follow
your own harness's working style, but respect the rules below.

## Read first

1. `README.md` — project overview.
2. `HANDOVER.md` — current state, what works, what is in flight.
3. `docs/plan/TASKS.md` — task board and wave history.
4. `docs/architecture/` — ADRs (decisions are binding until superseded).
5. `self-hosted/AGENTS.md` — additional rules for the self-hosted sub-app.

## Two apps in this repo

- **Historical root Next.js app** (`app/`, `components/`, `lib/`) — browser-only, medical
  data via client-side Supabase. See `docs/architecture/ADR-002-vercel-supabase.md`.
- **`self-hosted/`** — production Next.js web and Fastify API, deployed in
  Docker Compose with PostgreSQL. See `self-hosted/AGENTS.md`.

GitHub `main` is the canonical production application source. Kattappa works
from this branch, creates pull requests, and deploys an approved merged
revision. Make application changes in this repository and deploy the reviewed
revision through the approved release workflow.

Keep their boundaries: root-app code must not import from `self-hosted/` and
vice versa (architecture tests enforce this — run them).

## Hard rules

- **Medical data is a secret.** Never log, persist, or transmit patient health
  data outside approved stores. Test names/values must never reach
  `localStorage`, analytics, or logs.
- **Never commit secrets.** No `.env*` values, tokens, keys, passwords.
  `.env.example` files are placeholders only.
- **No medical interpretation.** The app presents values vs printed lab ranges
  only. Never add advice, diagnosis, or "this means" language.
- **i18n:** user-facing strings go through `lib/i18n/` — update EN/TE/KN.
- **Tests must pass** before committing: `npm test` (root) and tests inside
  `self-hosted/` for sub-app changes.

## Conventions

- Conventional commits (`feat:`, `fix:`, `docs:`, `chore:`), summary ≤ 72 chars.
- Work on `feat/<slug>` / `fix/<slug>` branches; `main` is protected by review
  discipline even when technically pushable.
- Ask before destructive operations (`reset --hard`, force-push, dropping data).
