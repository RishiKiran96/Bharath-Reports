# V1 — Standard Next.js production runtime for Vercel

You are a bounded implementation subagent in the `agent/vercel-runtime` git worktree. Parent orchestrator: GPT-5.6 Sol. Do not touch paths outside this worktree. Never deploy, log in, create a Vercel project, access secrets, modify DNS, or modify the VPS.

## Superseding decision
The prior Cloudflare Workers track is abandoned. Canonical current hosting is:
- Wix remains registrar + authoritative DNS.
- Existing apex/`www` remain on the VPS coming-soon page.
- `app.bharathreports.com` will be a Vercel-hosted Next.js app.
- Supabase Pro Mumbai is backend/Auth/RLS.
- Vercel Functions must run in Mumbai (`bom1`) to colocate with Supabase; exact domain DNS will come from Vercel dashboard later.

Do not use OpenNext, Wrangler, vinext, Vite, Cloudflare Workers/Pages, or guess a custom-domain CNAME.

## Deliverable
Convert the current experimental vinext/OpenAI Sites scaffold to the smallest production-grade standard Next.js Vercel setup while preserving the existing page.

1. Replace active vinext/Vite/OpenAI Sites scripts and dependencies with standard `next dev`, `next build`, and `next start`. Remove obsolete active Cloudflare worker/build/site scaffold and tests. **Do not delete or redesign `db/`, `drizzle.config.ts`, or Drizzle dependencies**; a parallel Supabase branch owns those files.
2. Add a minimal tracked `vercel.json` using official current schema to set the Node Function region to `bom1`. No project/team IDs, domains, credentials, guessed DNS, or environment values.
3. Add `/api/health` with a sanitized response and explicit `Cache-Control: no-store`.
4. Add central security headers appropriate for a health-record app (nosniff, frame denial, strict referrer policy, restrictive permissions policy). Add explicit `private, no-store` rules for `/api/*` and future authenticated `/app/*`; keep public marketing content cacheable. Do not add a CSP that breaks Next; document CSP as an auth milestone if deferred.
5. Add `.env.example` with placeholders/names only for Supabase public client settings; adjust `.gitignore` so `.env.example` is tracked but all real `.env*` remain ignored. Explicitly document that the service-role key is not a Vercel frontend/runtime variable in this architecture.
6. Preserve `coming-soon/` and the existing VPS scripts as the live apex rollback path. Clearly label the VPS application deploy script legacy without rewriting remote infrastructure.
7. Add/update tests for a standard Next build, health response/body, no-store and security headers, and home rendering. Tests must be deterministic and leave no server process behind.
8. Update README with local commands, Vercel GitHub workflow, synthetic-only preview posture, Mumbai function setting, exact-domain-record rule, and secret handling.
9. Check current official Vercel docs/package requirements. Vercel Hobby is non-commercial; document that production must use Vercel Pro (currently US$20/month base with usage credit) rather than silently relying on Hobby. Do not purchase it.
10. Run clean `npm ci`, build, lint, typecheck, and tests with explicit bounds. Do not claim pass unless it passed. Avoid unrelated copy/design changes.
11. Commit intended changes on `agent/vercel-runtime` with a conventional commit. No logs, env values, node_modules, `.vercel`, task prompt, or generated build output in git.

## Verified Vercel sensitive-data boundary

Vercel's current DPA Schedule 1 says customers are prohibited from including sensitive/special-category data in Customer Data. Therefore Vercel hosts public/static pages and a client-rendered authenticated app shell only. Medical payloads must travel browser-to-Supabase directly under RLS; privileged medical operations live Supabase-side. Do not create medical Vercel API routes, Server Actions, or SSR data fetches. `/api/health` is sanitized only. Keep `bom1` for non-medical functions. Document this boundary without offering legal assurances.

At end report commit hash, changed/deleted files, exact commands/results, unresolved issues, and integration notes. Concise.