# ADR-001 — Cloudflare Workers + Supabase Mumbai production stack

- **Status:** Superseded by [`ADR-002`](ADR-002-vercel-supabase.md)
- **Date:** 2026-08-20
- **Decision owner:** Founder
- **Orchestrator:** GPT-5.6 Sol

> Historical only. Do not implement this Cloudflare Workers/DNS plan unless the Wix registration and hosting decision are explicitly re-evaluated.

## Context

The existing public page is static nginx content on a Contabo VPS in France. The application itself is only a Next.js prototype. The earlier pilot plan put Next.js and PostgreSQL on that VPS to avoid a France-to-Mumbai database round trip, then migrated later. The founder has now chosen to pay for the lower-operations India launch stack immediately and avoid building two deployment architectures.

The product will hold family health records. Tenant isolation, recoverability, OTP abuse controls, and explicit consent are release gates; speed is achieved by reducing features and running work in parallel, not by weakening those controls.

## Decision

### Runtime

- Deploy Next.js App Router to **Cloudflare Workers** through the current supported `@opennextjs/cloudflare` adapter.
- Do not use the experimental vinext/OpenAI Sites scaffold and do not start a new Cloudflare Pages deployment.
- Use Cloudflare Workers preview deployments first, then `app.bharathreports.com`, then the apex only after smoke and rollback tests.
- Every authenticated, RSC, and API response containing user data is `private, no-store`. No medical data is written to browser storage or PWA caches.

### Data and authentication

- Use **Supabase Pro in Mumbai (`ap-south-1`)** for PostgreSQL, Supabase Auth, managed backups, and the Data API.
- Use Supabase phone Auth rather than custom OTP/session tables.
- Browser and Worker requests use the Supabase publishable/anon key plus the logged-in user's JWT. Authorization is enforced by deny-by-default PostgreSQL RLS using `auth.uid()`.
- The Supabase `service_role` key must never be present in browser code or the Cloudflare Worker. Privileged operations use narrowly scoped, reviewed SQL RPCs or Supabase server-side functions.
- Drizzle provides PostgreSQL schema/types and migration support; Supabase SQL migrations remain the deployable record for RLS, functions, grants, and policies.
- Runtime application queries use Supabase clients/Data API initially. Direct Worker-to-Postgres connections and Hyperdrive are deferred unless measured performance requires them.

### OTP

- Production SMS uses a Supabase Send SMS Hook integrated with MSG91 after Indian DLT approval.
- Cloudflare Turnstile/Supabase CAPTCHA, Supabase Auth limits, application invite allowlisting, and MSG91 spend limits protect the OTP path.
- Fixed/dev OTP is synthetic-only and must be impossible in a production build and environment. Real health data is blocked until carrier-tested DLT OTP works.

### DNS and domains

- Wix remains the registrar; Cloudflare becomes authoritative DNS. A registrar-transfer lock does not normally prevent changing nameservers.
- Before changing nameservers, Cloudflare must contain the current apex `A` record to `169.58.181.221` and `www` alias so the existing coming-soon page remains live.
- The nameserver switch and application cutover are separate changes. First activate the zone while the apex remains on the VPS, then attach the Worker to `app.bharathreports.com`, then cut over the apex after the application passes its launch gate.

### Environments and secrets

- Production and development use separate Supabase projects; development contains synthetic data only. Production also contains synthetic data until the real-data pilot gate passes.
- Cloudflare preview/production configuration and Supabase dev/production configuration remain separate.
- Secrets live in Wrangler secrets, Supabase Vault/hook secrets, or provider consoles. `.env*`, database passwords, service-role keys, MSG91 keys, and recovery keys are never committed or pasted into chat.

### Operations and backups

- Supabase Pro managed backups are the primary production backup. A restore drill is required before real data.
- A second encrypted logical backup is added only with a named runner and tested restore path; this ADR does not claim that Workers can run `pg_dump` or that R2 guarantees India-only storage.
- The old VPS remains a rollback host for the static page and may perform PII-free uptime checks. It receives no health data, tokens, phone numbers, support text, or database dumps unless a later, explicit cross-border processing decision is documented.

## Cost expectation

- Supabase Pro: approximately US$25/month before tax and project compute differences.
- Cloudflare Workers Paid: approximately US$5/month before tax and overages.
- SMS, tax, FX/card charges, and optional storage are additional. Practical budget: roughly **₹3,200–₹3,600/month plus SMS**, not a guaranteed ₹2,700 all-in.

## Consequences

### Benefits

- One production architecture from pilot through launch.
- Database/auth/backups are managed in Mumbai.
- App delivery is close to Indian users while database round trips terminate in Mumbai.
- Less VPS/PostgreSQL operational burden for a solo founder.

### Trade-offs

- More vendor surface and recurring cost.
- Cloudflare edge execution does not remove database latency; N+1 and sequential queries still matter.
- Phone-only identity retains SIM-swap/number-recycling risk.
- Supabase RLS and privileged RPCs become the critical security boundary and require independent testing.
- Mumbai database placement does not mean every processor or backup is India-only; legal/privacy language must remain precise.

## Superseded decisions

This supersedes the pilot architecture in the earlier draft `docs/plan/MASTER-PLAN.md`: VPS-hosted Next.js, local PostgreSQL, custom OTP/session tables, and a later India-mode migration. The VPS stays only as the current static origin/rollback surface until apex cutover.
