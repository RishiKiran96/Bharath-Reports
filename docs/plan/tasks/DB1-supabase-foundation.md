# DB1 — Supabase PostgreSQL schema + RLS foundation

> Hosting update: Vercel replaces Cloudflare for the frontend; the database/Auth/RLS deliverable is unchanged.

You are a bounded implementation subagent working in the `agent/supabase-foundation` git worktree for Bharath Reports. The parent orchestrator is GPT-5.6 Sol. Do not touch any path outside your current worktree. Do not connect to Supabase, deploy, access secrets, or modify the VPS.

## Context and fixed decisions
- Production: Supabase Pro in Mumbai for Postgres + Supabase Auth phone OTP; standard Next.js on Vercel Functions in Mumbai (`bom1`).
- Use Supabase Auth (`auth.users`) and JWT-backed Row Level Security. Do NOT create custom OTP/session tables and do NOT use service-role for user-context CRUD.
- Product is a family health-record app. `person` is the subject of records; `auth user` is a login identity. Children/dependents can be persons without accounts.
- Real-data launch requires deny-by-default RLS and automated two-user isolation tests from day one.
- V1: profiles, families/memberships, persons, reports with multi-test results, medications, conditions, allergies, consents, feedback, help requests, audit events, account deletion requests. Outreach/marketing data must be in a separate `outreach` schema and inaccessible through the public Data API by default.

## Deliverable
Implement a first production-grade, reviewable Supabase migration and matching Drizzle PostgreSQL schema.

1. Add Supabase project structure (`supabase/config.toml`, migrations, SQL tests/seed if appropriate), with no linked project IDs or credentials.
2. Design UUID/timestamptz/check constraints/indexes/FKs/cascade behavior carefully. Keep medical values out of audit payloads. Normalize Indian phone handling through Auth rather than leaking phone numbers into medical tables.
3. Add hardened helper functions for current user/family/person permission checks. Any `security definer` function must have a fixed safe `search_path`, least privilege, and explicit grants/revokes.
4. Enable and FORCE RLS where appropriate on every exposed table. Policies must be deny-by-default and cover SELECT/INSERT/UPDATE/DELETE; child rows such as report results cannot be accessed by guessing a parent UUID. Users cannot assign themselves owner/manager membership or approve adult access via direct client writes.
5. Separate privileged mutation paths that will later be called by trusted server code/RPC, while minimizing elevated code. Document the trust boundary.
6. Include an append-only audit mechanism for mutations without medical values in logs. Do not pretend DB audit alone solves all application events; document gaps.
7. Include production-safe deletion semantics. A deletion request must survive or be recorded without retaining health data improperly; explain backup retention caveat.
8. Add SQL/pgTAP-style tests that create two auth users/families and prove cross-tenant reads and writes fail for every medical relation, plus child/manager cases. If tests cannot run without Docker/local Supabase, still add a deterministic runner/document exact command and report not run.
9. Replace current SQLite/D1 Drizzle config/schema with Postgres equivalents suitable for typed app code and migrations. Use env variable names only (`DIRECT_URL` for migrations if chosen); no URL values.
10. Add concise docs explaining migration order, local test commands, production linking/push safety, rollback posture, and why service-role must never reach browser code.
11. Run available static checks/tests. Commit intended changes on `agent/supabase-foundation` using a conventional commit. Do not commit task prompts/logs/env files.

## Security quality bar
This handles health data. Prefer a smaller coherent schema over fake completeness. Do not create permissive `using (true)` policies. Do not expose `outreach`. Do not trust user-supplied owner IDs. Do not use mutable JWT metadata for authorization. Explicitly call out anything requiring independent review.

At the end report: commit hash, schema/table list, policy model, tests run/results, untested items, and integration notes. Be concise.