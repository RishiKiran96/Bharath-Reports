# Astra execution plan — 2026-09-06

Status: planning/reconnaissance active; **not deployed, not approved for real health data**.
Authority: founder delegation on 2026-09-06 and accepted ADR-003 (2026-09-02) in the preserved reference tree. This branch starts at `7699a0a`; original dirty branch remains untouched.

## Product and boundaries
Bharath Reports is a mobile-first Indian personal/family health record keeper. Text reports are the core, not image uploads, diagnosis, AI, payments, ABHA, or doctor sharing. V1 product includes self/dependent profiles, reports/results, summaries, export/deletion, consent and audit. First implementation milestone is deliberately a **synthetic self-profile vertical slice**; dependent access needs explicit guardian/adult consent design before enablement.

## Hosting decision
1. **Selected:** existing registered `bharathreports` VPS, Nginx -> separate Next.js web and Node/Fastify API -> plain private PostgreSQL. Non-root `bluearrow` services and isolated `/opt/bluearrow`; database role separate from all existing apps. Browser uses same-origin `/api/v1`, never database credentials.
2. Self-hosted Supabase: technically possible but explicitly rejected by ADR-003; trial infrastructure is not permission to adopt it or remove it.
3. Vercel/hosted Supabase: rejected founder direction; no cloud app runtime, cloud auth, or managed DB dependency.
4. Containers may be useful for disposable local PostgreSQL/tests; do not introduce a second orchestrator on the shared VPS merely to package two Node services.

Single-server runtime is not high availability or a backup. SMS delivery and encrypted off-host backups remain external operational dependencies; no promise of literal zero external services.

## Architecture / security decisions (Astra-approved implementation contract)
- Retain Next.js/TypeScript and brand assets. Remove Cloudflare/Vinext/Vercel/Supabase from active runtime/dependency/build graphs. Archive unused baseline runtime files rather than silently reactivating them.
- Dedicated API with Fastify, pg and Zod; no home-grown crypto algorithms. Use Node crypto CSPRNG, HMAC/SHA256, timing-safe compare as appropriate. SQL parameterization and bounded input everywhere.
- API authorization checks authenticated user ownership/membership on every object operation. Never authorize from submitted owner IDs. Start with self-only profile ownership. Central transaction wrapper; DB grants deny schema changes to runtime role. Tenant isolation has adversarial multi-user tests.
- Opaque random session in HttpOnly/Secure/SameSite=Lax host-only cookie, server stores hash only. Revocation/expiry in PostgreSQL; no JWT/localStorage session. Production `__Host-` cookie, explicit localhost-only synthetic development exception.
- Unsafe requests require exact allowlisted Origin + JSON content type; reject missing/null/untrusted Origin, no permissive CORS. Nginx supplies trusted client IP; no trusting arbitrary X-Forwarded-For. SameSite is defense-in-depth, not sole CSRF control.
- Invite-only OTP, generic request response, cryptographic randomness, short TTL, attempt caps/resend cooldown, atomic consume, durable per-phone/per-IP/global limits and global send budget. Hash/HMAC secrets and bind challenge to intended phone/invite. No SMS enabled in first slice. Synthetic test gateway cannot activate in production.
- Auth/API/medical responses `Cache-Control: private, no-store`; no service worker, browser database, third-party analytics, or third-party fonts/scripts on medical screens. Do not log request bodies, querystrings, OTPs, cookies, phones, names or clinical values. Sanitized event IDs/codes only. Exception (2026-12-27): first-party, server-side operational events (allowlisted names/reason codes) and server-side pageview forwarding to the self-hosted Umami instance are permitted for the Control Centre/monitoring; no clinical content, query strings, feedback text, or browser tracker/session replay.
- Consent text version and affirmative acceptance recorded, no health values in audit events. Export authenticated and no-store, explicit user download only. Deletion requires recent reauthentication/confirmation design; hard deletion, retention and backup erasure semantics documented before pilot.

## Milestones and ownership
| ID | Owner/model | Deliverable | Acceptance |
|---|---|---|---|
| B0 | DeepSeek V4 Flash | Domain/auth/backend coupling audit | bounded report reviewed |
| F0 | GLM 5.3 Flash | UI/runtime coupling audit | route and reuse map reviewed |
| O0 | Muse Spark 1.3 Contributor | Operations/threat-model review | risks & offline blockers explicit |
| B1 | DeepSeek V4 Flash | Plain PostgreSQL/API synthetic slice | migrations, auth/isolation/replay tests, no production bypass |
| F1 | GLM 5.3 Flash | Clean Next.js runtime + synthetic self/report UI | build/typecheck; cookie API; no cloud deps or persistence |
| O1 | Muse Spark 1.3 Contributor | Deployment templates and runbooks | dry-run/validation; no remote mutations; staging/rollback/backups |
| R1 | Astra + independent worker | Integration + adversarial review | real tests; fix critical/high findings; lockfile audit |
| D1 | Astra with founder approval | Isolated server staging | SSH gate/inventory; free ports; backups; health and smoke |
| P1 | Founder + Astra | Real-data pilot | all launch gates passed; separate explicit approval |

## Resource and execution discipline
Three workers maximum per wave, named roles, restricted path ownership, 20-minute wall-clock budget each. Small task briefs; no parent conversation copied to workers. Audit workers have only read/grep/find/ls tools. Implementation tools are NOT an OS sandbox: restrict paths by instructions, review all diffs, and give no server task/credentials. Do not claim complete sandbox isolation. Raw events local and gitignored; observer board serves only status/activity/final reports on 127.0.0.1:4310. No auto-merge/deploy or recursive delegation. Provider error is a failed task, not a silent switch to an expensive model.

## Current blockers / founder gates
- SSH gate timed out on 2026-09-06. Skill diagnostics: alias/key/pin present, server unreachable; no live inventory obtained. No blind retries or server changes. Founder may need to restore server/network access.
- Port suggestions and capacity from old server notes are **unverified** until live inventory; shared host must not be disrupted.
- Select off-host encrypted backup destination and recovery targets (proposed pilot RPO <=24h, RTO <=4h, subject to founder approval); run restore drill before real data.
- DLT/MSG91 approvals/credentials, phone recovery/SIM-recycling policy, consent/privacy/grievance/retention review, actual server location and legal processing requirements remain pilot gates.
- Dependencies inherited from pre-cloud base are dated. Pin compatible reviewed versions, produce lockfiles and check advisories. Passing code tests does not waive vulnerability review.

## R3 integration decisions — 2026-09-06 evening
- Approved browser persistence exception: language preference ONLY, literal `br-lang`, validated enum `en|te|kn`, isolated in `lib/preferences/language.ts`. Never persist names, records, images, tokens, session IDs or other preferences through this exception. Architecture tests must scan the whole active `lib` tree and the Next config file, narrowly permit the two reviewed storage calls, and reject other keys/call sites.
- OCR has been added to the synthetic prototype, superseding the initial no-image milestone scope only. It is not approval for real-data external processing. Images leave this server for the configured external gateway/model; local memory-only handling does not establish upstream non-retention. Real-report OCR remains blocked pending provider processing/retention/location terms and appropriate privacy/consent review. Never claim upstream zero storage without verified evidence.
- OCR catalog matches are suggestions, not clinical truth: explicit selection required before save; keep lab-provided units/ranges editable and do not overwrite them with typical adult catalog ranges. Cancel pending client OCR work on logout/unmount/reset and ignore stale results. Client cancellation cannot undo a request already received by an upstream service.
- R3 coding delegated to OpenCode Go Muse Spark 1.3 Contributor, bounded brief/log/report in `.agent-runs/waves/R3-*`. Lead reviews changes and independently verifies gates. No expensive fallback, server restart or deployment authorized by this repair wave.

## Sources (checked 2026-09-06)
- https://nextjs.org/docs/app/guides/self-hosting — standard Node deployment and reverse-proxy guidance.
- https://dev.opencode.ai/docs/go/ — provider model IDs/endpoints; actual availability also requires a successful call.
- Reference `docs/architecture/ADR-003-single-vps-self-hosted.md` — binding founder architecture.
- `~/.pi/agent/skills/vps/references/server-bharathreports.md` — dated inventory only.
