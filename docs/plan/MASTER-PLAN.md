# Bharath Reports V1 — production master plan

> **Status:** Accepted architecture; upstream-reuse wave is the next product move · **Date:** 2026-08-21
> **Founder:** Rishi Kiran · **Orchestrator:** GPT-5.6 Sol · **Codename:** Blue Arrow

## 1. Goal and launch posture

Build and deploy the text-first family health-record V1 on the final current stack as quickly as possible. Speed comes from parallel bounded work and a frozen feature set, not from accepting health data before authentication, tenant isolation, consent, restore, and incident controls pass.

Three states remain separate:

1. **Infrastructure production:** Vercel and Supabase Mumbai are live with synthetic data.
2. **Invited real-data pilot:** 30–50 allowlisted adults after Gate B in `docs/production/LAUNCH-GATES.md`.
3. **Public production:** open registration only after pilot evidence and Gate C.

## 2. Accepted architecture

The binding decision is `docs/architecture/ADR-002-vercel-supabase.md`. It supersedes the Cloudflare Workers ADR.

```text
Wix authoritative DNS
   ├── bharathreports.com + www ──► existing VPS static landing
   └── app.bharathreports.com ────► Vercel CDN
                                             │ public pages + static/CSR app shell only
                                             │ NO medical payloads
User browser ── publishable key + user JWT ──► Supabase Data API / reviewed RPCs
                                             │ auth.uid()-based RLS
                                             ▼
                                    Supabase Pro Mumbai (ap-south-1)
                                             ├── Auth Send SMS Hook → MSG91/DLT
                                             └── managed backups
```

- Use native standard Next.js on Vercel, not vinext, OpenNext, Workers, or Pages.
- Vercel may render public content and sanitized health checks, but the authenticated application is a client-rendered shell. Medical records never pass through Vercel SSR, Server Components, middleware, Server Actions, route handlers, logs, or analytics.
- Browser-to-Supabase requests use the publishable key and user JWT. RLS is the security boundary; client route hiding is not authorization.
- Pin any non-medical Vercel Functions to `bom1`; the documented new-project default is `iad1`.
- Supabase Auth owns OTP and sessions; custom OTP/session tables are not built.
- RLS ships in the first migration. Privileged medical operations remain in narrowly scoped Supabase-side functions/RPCs.
- Person and user remain distinct: dependents may exist without login identities.
- Authenticated app-shell responses are `private, no-store`; no medical data enters browser persistent storage, CDN caches, URLs, analytics, Vercel logs, ntfy, or GitHub.
- The Supabase service-role key does not exist in browser code or Vercel configuration.
- The no-medical-data Vercel boundary follows the current Vercel DPA prohibition on sensitive/special-category Customer Data and must be contractually reviewed before real data.

## 3. V1 scope (frozen)

### In

- Invite-only phone login through production OTP.
- Onboarding: versioned account consent, language, first self profile.
- Family dashboard and person timeline.
- Add child with guardian attestation; an adult requires explicit authorization.
- Manual multi-result report entry and CRUD.
- Summary: blood group, allergies, conditions, medicines, emergency contact.
- Search, JSON/CSV/print export, account deletion.
- Feedback/help with PII-free notification metadata.
- English, Telugu, Kannada product and legally material text.
- Audit events without medical values.

### Out

Images/PDFs, OCR, AI, ABHA, doctor accounts, public share links, payments, diagnosis/treatment recommendations, and open registration before the invited pilot exits.

## 3.1 Accepted upstream-reuse strategy

The binding implementation plan is `docs/plan/UPSTREAM-REUSE-PLAN.md`. The project will not fork a clinic EHR or replace the existing Supabase foundation. It will:

- clone exact, pinned, gitignored source snapshots of MediKeep, Health Samurai PHR, Medplum, and the Nirmitee ABDM FHIR examples;
- adapt MediKeep's Mantine PHR shell, forms, cards, report entry, search, export, responsive and test patterns;
- adapt Health Samurai's family/patient chart, generic health CRUD, summary composition, questionnaire flow, and FHIR resource usage;
- consume pinned Medplum FHIR TypeScript packages instead of building or copying a FHIR type system;
- retain ABDM bundles as deferred synthetic interoperability fixtures, without adding ABHA/ABDM runtime scope to V1;
- keep Supabase Auth, the existing schema/RLS/RPCs, browser-only medical data path, consent/deletion logic, and Blue Arrow security tests authoritative.

Every copied or substantially adapted file requires provenance and license tracking. Upstream authentication, backends, migrations, server routes, storage, OCR, AI, clinician/admin workflows, and authorization checks are excluded. The exact repository pins, donor paths, target paths, reuse classes, subagent contract, and acceptance gates live in the reuse plan.

## 4. Security invariants

- Every exposed user table has deny-by-default RLS before reachability.
- Two unrelated users/families prove cross-tenant SELECT/INSERT/UPDATE/DELETE denial for every table, child table, and RPC.
- Production and preview environments never share Supabase projects, users, secrets, or data.
- Untrusted preview builds receive no production environment values.
- Automated architecture tests and code review reject medical Supabase queries in Vercel server code (`"use server"`, route handlers, middleware, SSR/server components).
- Fixed/dev OTP is impossible in production.
- OTP has CAPTCHA, rate limits, invite allowlisting, and provider spend controls.
- Export, deletion, phone change, and adult authorization require recent re-authentication.
- Auth/data responses remain no-store on Vercel and show no cache hit.
- Backups pass a restore drill.
- Each release has Vercel instant rollback, schema compatibility, maintenance mode, and OTP/session kill switches.
- Real health data is blocked until Gate B passes.

## 5. Data domains

Core public schema: `profiles`, `families`, `family_memberships`, `persons`, `reports`, `report_results`, `medications`, `conditions`, `allergies`, `consents`, `audit_events`, `feedback`, `help_requests`, `deletion_requests`.

Marketing/lead consent stays in a separate non-exposed `outreach` schema. Phone numbers remain primarily in Supabase Auth; medical tables do not duplicate them without a documented need.

## 6. Environment model

| Environment | Frontend | Backend | Data rule |
|---|---|---|---|
| Local | `next dev` client shell | separate dev project | synthetic only |
| Preview | protected Vercel static/CSR preview | same synthetic-only dev project or dedicated staging | never production data/secrets |
| Production infrastructure | generated URL then `app.bharathreports.com` | Pro Mumbai production | synthetic until Gate B; no medical data through Vercel |
| Apex | static coming-soon on VPS | none | collects nothing |

Production deploys originate from protected `main`. Vercel project access is restricted to the one private GitHub repository. Environment values are scoped explicitly to Development, Preview, or Production.

## 7. Execution waves and agents

Each task uses an isolated Git worktree and fresh-context agent. GPT-5.6 Sol writes acceptance criteria, reviews diffs, runs integration tests, and performs cloud operations. Security-critical authors and reviewers differ.

| Track | Primary model | Review |
|---|---|---|
| Vercel/standard Next runtime | DeepSeek V4 Pro | GPT-5.6 Sol + security review |
| PostgreSQL schema/RLS | DeepSeek V4 Pro | GPT-5.6 Sol + separate adversarial reviewer |
| Auth/privileged flows | DeepSeek V4 Pro | orchestrator + independent reviewer |
| Bounded UI/API slices | DeepSeek V4 Flash | orchestrator tests |
| Design/i18n/a11y | Kimi K3 | orchestrator/browser audit |
| Threat model/launch gates | Kimi K3 | orchestrator correction |
| Production integration/ops | GPT-5.6 Sol | evidence + founder go/no-go |

The completed Cloudflare runtime commit `8f8313e` on `agent/cf-runtime` is audit-only and must not be merged under this decision.

### Wave 0 — foundation complete/review

- Standard Next.js Vercel runtime conversion is complete.
- Supabase schema/RLS migration and isolation test foundation is in review; local pgTAP and PostgREST probes pass, while hosted-development compatibility and independent review remain required.
- Vercel-adapted threat model and launch gates are complete.
- Founder creates Supabase/Vercel accounts and starts DLT/MSG91.

### Wave R — immediate next product move: pinned upstream acquisition and reuse

Execute `UP0` then `UP1` from `docs/plan/TASKS.md` before feature UI implementation:

- create reproducible shallow/sparse clones at the exact accepted commits under gitignored `.upstream/`;
- add third-party notices, upstream inventory, and per-file adaptation tracking;
- prove the Mantine 8.3.18 + Next.js client-only compatibility baseline;
- add the browser-only Supabase data boundary and architecture tests;
- then build each V1 vertical slice by adapting the exact donor paths in `docs/plan/UPSTREAM-REUSE-PLAN.md`.

Human-blocked Vercel/Supabase/DLT setup may continue in parallel, but no feature agent may bypass `UP0` provenance or the `UP1` client/security boundary.

### Wave 1 — synthetic infrastructure production

- Integrate/review Wave 0 and pass clean build/lint/typecheck/tests/secret scan.
- Push reviewed `main`; import the private repository into Vercel Pro.
- Deploy generated Vercel URL; verify `bom1`, health, headers, logs, environment separation, and instant rollback.
- Apply migrations to development, run isolation/advisor tests, independently review, then apply to production synthetic-only.
- Attach `app.bharathreports.com` with the exact Vercel-provided Wix record and verify TLS. Apex remains untouched.

### Wave 2 — auth and onboarding through the reuse boundary

- Browser Supabase client/session handling and client-side route UX; RLS remains authorization. No medical SSR or Vercel auth middleware.
- Invite allowlist, supported CAPTCHA, Auth limits, and fixed-OTP dual kill.
- MSG91 Send SMS Hook and carrier test when DLT is approved.
- Consent/language/self-profile onboarding with reviewed privileged bootstrap.

### Wave 3 — upstream-assisted product vertical slices

Build complete slices in the order and from the donor paths defined in `docs/plan/UPSTREAM-REUSE-PLAN.md`: dashboard/family; reports/timeline; summary/search; adult/child authorization; export/deletion; feedback/help; i18n/a11y/PWA shell; client-side FHIR export. Upstream code never overrides the Blue Arrow schema, RLS, scope, or medical-data boundary.

### Wave 4 — real-data gate and pilot

Independent RLS/auth review; production denial rerun; restore and kill-switch drills; legal/consent publication; full smoke journey; then invite-only pilot. The apex can later link or redirect to `app`, but need not move off the VPS for the pilot.

## 8. Founder actions

Follow `docs/production/FOUNDER-CHECKLIST.md`:

1. Leave Wix DNS and Cloudflare nameservers/plans unchanged.
2. Create Pro Supabase production in Mumbai plus synthetic-only development; log in via CLI and share only project refs.
3. Create Vercel Pro account with selected-repo GitHub access; wait to import until runtime is pushed.
4. Start DLT/MSG91 now.
5. Add `app` in Wix only using the exact Vercel dashboard record after preview tests.

## 9. Cost and latency

Current documented base: Vercel Pro US$20/month + Supabase Pro about US$25/month, before taxes, FX, SMS, and overages. Budget roughly US$45 base (approximately ₹4,000+) and verify the actual checkout total. Hobby is not the production fallback because its official terms restrict it to non-commercial personal use.

The browser connects directly to Supabase Mumbai for health data; Vercel serves the global static app shell and any sanitized functions are pinned to `bom1`. Avoid N+1/sequential Data API calls and measure p50/p95 over real Indian mobile networks.

## 10. Definition of done

Task dependencies live in `docs/plan/TASKS.md`. Source acquisition and feature reuse are governed by `docs/plan/UPSTREAM-REUSE-PLAN.md`. Security state is determined by `docs/production/LAUNCH-GATES.md`; a successful Vercel deployment alone is not permission to collect real health data.
