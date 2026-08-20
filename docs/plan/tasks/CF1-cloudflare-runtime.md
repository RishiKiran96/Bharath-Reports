# CF1 — Production Cloudflare Workers runtime spike

> **SUPERSEDED / AUDIT ONLY. Do not execute or merge.** ADR-002 replaced this track with Vercel because Wix authoritative nameservers cannot be changed.

You are a bounded implementation subagent working in the `agent/cf-runtime` git worktree for Bharath Reports. The parent orchestrator is GPT-5.6 Sol. Do not touch any path outside your current worktree. Do not deploy, authenticate, create cloud resources, access secrets, or modify the VPS.

## Context
- Current repo is a tiny Next.js 16.2.6 App Router landing prototype created from an experimental vinext/OpenAI Sites scaffold.
- Production decision is now: full-stack Next.js on **Cloudflare Workers**, using the current official OpenNext Cloudflare adapter; data/auth later comes from Supabase Pro Mumbai.
- We need a repeatable production runtime that can deploy first to `*.workers.dev`, then `app.bharathreports.com`, without changing the app design yet.
- Health data must never be cached. No secret values belong in git.

## Deliverable
Convert the repository from vinext/OpenAI Sites/D1 scaffolding to a production-ready, pinned OpenNext Cloudflare Workers setup.

1. Verify the current official Cloudflare/OpenNext requirements from installed package metadata or official online docs if available. Do not guess obsolete Pages configuration.
2. Replace vinext/Vite/OpenAI Sites build plumbing with `@opennextjs/cloudflare` and Wrangler.
3. Add the canonical OpenNext config and `wrangler.jsonc` (or official equivalent), pinning a compatibility date/flags that work. Use a safe worker name and enable `workers.dev`; do not put account IDs, routes, DB URLs, or secrets in tracked files.
4. Update package scripts for local Next dev, production build, local Worker preview, CF type generation if appropriate, and explicit deploy. Keep deploy a manual script; never run an actual deploy.
5. Add `/api/health` returning only sanitized app status and explicit `Cache-Control: no-store`.
6. Add central production response headers appropriate for a health-record app (at minimum nosniff, frame denial, referrer policy, permissions policy; CSP only if it is correct and does not break Next). Ensure authenticated/medical routes can be marked no-store; document the cache rule.
7. Replace/remove obsolete worker/, build/, vite config, D1 example, custom install/build validation only where truly obsolete. Preserve the existing page and VPS deployment script unless replacement is needed; clearly mark VPS deployment legacy rather than silently breaking rollback.
8. Update README with exact build/preview/deploy commands and secret-handling rule.
9. Add/adjust automated tests for build artifact and `/api/health`. Run clean install/build/test/lint/typecheck (as available). Do not claim a command passed unless it did.
10. Commit all intended changes on `agent/cf-runtime` with a conventional commit. Do not commit local logs, node_modules, env files, or the task prompt.

## Acceptance constraints
- `npm ci` and production OpenNext build work from the lockfile.
- No vinext, Cloudflare Vite plugin, OpenAI hosting manifest, D1 binding, or fake DB remains in active production code.
- A future `npm run deploy:cf` is the only action needed after Wrangler auth, but you do NOT execute it.
- Existing home page still renders.
- No real credentials.

At the end report: commit hash, changed files, exact commands/results, unresolved risks (especially Next 16 adapter compatibility), and integration notes. Be concise.