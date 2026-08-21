# Bharath Reports — Threat Model (SEC2)

> **Status:** Independent pre-production review. Author: security-gates reviewer (SEC2), for orchestrator GPT-5.6 Sol.
> **Scope:** Standard Next.js on Vercel Pro, with Vercel Functions explicitly configured for Mumbai (`bom1`), Supabase Pro Mumbai (`ap-south-1`) Auth/Postgres/RLS, MSG91 SMS after DLT, and an ntfy-based ops channel. The app is invite-only for a 30–50 adult pilot and stores manually entered health values in EN/TE/KN.
> **Out of scope:** OCR/images/AI/payments/ABHA (deferred). This is not legal advice or a compliance certification.
> **Architecture note:** Wix remains registrar/authoritative DNS; apex and `www` remain on the VPS landing page; `app.bharathreports.com` uses the exact Vercel-provided DNS record. Cloudflare Workers/DNS/Paid are not in this design. Turnstile or hCaptcha may be used as a provider-neutral CAPTCHA control.
>
> **Contract constraint (binary):** Vercel DPA Schedule 1 §6 currently prohibits sensitive or special-category data in Customer Data. Treat medical records as prohibited from the Vercel processing plane absent explicit written contractual approval. Vercel Pro and `bom1` do not waive this restriction. The canonical design is public/static Next pages plus a client-rendered authenticated shell; the browser talks directly to Supabase under RLS, privileged medical operations remain Supabase-side, and medical data never enters Vercel SSR, Server Actions, route/API payloads, logs, or analytics. Before real data, counsel must confirm this boundary and whether separate written confirmation from Vercel is required.

## 1. Assets (ranked by harm)

| # | Asset | Why it matters |
|---|---|---|
| A1 | Health values, conditions, allergies, medicines | Sensitive personal data; leakage can cause personal, familial, and reputational harm |
| A2 | Phone numbers and account identifiers | PII and an account-takeover target |
| A3 | Family/guardian relationship graph | Reveals dependents and family structure |
| A4 | Access and refresh tokens | Direct account access |
| A5 | Consent, authorization, and audit records | Evidence of lawful sharing and security events |
| A6 | Supabase, MSG91, CI, and backup credentials | Can enable broad compromise or spend |
| A7 | Database backups | A complete copy of the most sensitive assets |
| A8 | Deployment configuration, source, and environment variables | Can expose code, credentials, or production access |
| A9 | Vercel/Supabase/MSG91 logs and analytics | May accidentally contain identifiers or health data |

## 2. Actors

- **Abusive or curious family member (high):** shared devices, known phone numbers, or control of a dependent's SIM.
- **Malicious invited user (medium):** authenticated probing of RLS, IDOR, exports, and family grants.
- **OTP abuser/SIM swapper (medium):** SMS harassment, account takeover, and provider spend abuse.
- **Botnet (medium):** endpoint enumeration and OTP request abuse.
- **Untrusted pull-request author or compromised dependency (low probability/high impact):** code or build-time exfiltration.
- **GitHub/Vercel integration attacker (low probability/high impact):** access to source, deployments, previews, or environment configuration.
- **Founder error/compromise and provider insider/misconfiguration (medium/low):** the founder currently controls the admin plane.
- **Support-scammer (medium):** attempts to change a number or obtain data through the founder.

## 3. Trust boundaries and rules

```text
[User browser/PWA] --TLS--> [Vercel CDN / static public pages + client shell]
        | publishable/anon key + user JWT
        +------------------------------> [Supabase Auth + PostgREST/RPC
                                           -> Postgres/RLS in ap-south-1]

[Non-medical Next route handlers / Functions bom1] (only if separately justified)
[GitHub protected main] -> [Vercel build/deployment/preview]
[Founder admin plane: GitHub, Vercel, Supabase, MSG91, Wix]
[Supabase managed backup; optional named runner -> encrypted logical backup]
[Supabase Auth -> MSG91 -> carrier/DLT]
[PII-free alerts -> ntfy]
```

1. The Vercel plane serves public/static pages and a client-rendered authenticated shell. The browser uses the publishable/anon key plus its user JWT to call Supabase directly under RLS. Medical data is not sent to Vercel SSR, RSC, Server Actions, route/API handlers, build output, logs, or analytics. Privileged medical operations remain Supabase-side.
2. Browser and Vercel application code use only the publishable/anon key plus the authenticated user's JWT. **No production service-role key is present in Vercel, its environments, the browser, the repository, or the deployable artifact.**
3. Authorization uses PostgREST settings derived from a verified Supabase JWT. One canonical helper requires the signed `authenticated` role, rejects anonymous claims, and supplies identity to both RLS and reviewed RPCs. Browser input must never be copied into claim settings, and users receive no direct database connection. `security definer` functions are exceptional, narrowly granted, and reviewed.
4. Every preview, PR build, and non-production environment uses a separate synthetic-only Supabase project. It receives no production secrets, tokens, records, or service-role key. Preview protection is enabled; sensitive values never appear in preview URLs.
5. Vercel logs, analytics, build output, and request metadata are treated as potentially public-to-admin and vendor-processed. They contain no health values, OTPs, tokens, or unnecessary PII. Do not put PII in URLs/query strings.
6. SMS carries only the minimum phone/OTP material needed by MSG91/carriers. ntfy messages carry counts and non-reversible or approved pseudonymous identifiers only.
7. Supabase managed backups are the baseline. If an encrypted logical backup is needed, a **named runner** and owner, schedule, encryption key custody, destination, retention, and restore procedure must be documented. Do not assume Vercel can run `pg_dump`, or that any backup provider is India-only.

## 4. Product abuse cases and controls

- **Silent adult profiling:** adult profiles require approval to the adult's own phone before data is shared; record consent/version and make revoke-access visible.
- **Guardian overreach after majority:** at 18, access becomes re-authorization/request flow; this is a launch gate before a managed minor reaches majority.
- **Shared/unlocked device:** short session policy, prominent sign-out, no health data in local storage/notifications, and step-up OTP for export/delete/number change.
- **OTP bombing and enumeration:** per-phone and per-IP limits, CAPTCHA (Turnstile or hCaptcha), identical unknown-number responses, MSG91 spend alert/cap, and a tested disable switch.
- **Export coercion:** fresh step-up, tenant-scoped Supabase-side export, audit event, no-store handling, and no PII in URL/query parameters.
- **Support impersonation:** documented identity verification; number change requires old-number verification or a documented cooling period and notification.
- **Deletion-as-harm:** step-up and confirmation, grace/soft-delete policy, and retained metadata-only audit event.
- **Stale invitation replay:** tokens are short-lived, phone-bound, revocable by the returned token, deduplicated, and invalidated when the issuing manager loses authority; hosted HTTP tests cover replay and claim mismatch.

## 5. Ranked threats

Rank reflects the 30–50-user pilot. **Bold P0 items must be closed before real data (Gate B).**

| ID | Threat | L | I | Rank | Primary mitigations |
|---|---|---:|---:|---|---|
| **T0** | **Medical data enters the Vercel processing plane despite the DPA restriction** | M | Critical | **P0** | Binary architecture test proves public/static pages + client-rendered auth shell, direct browser-to-Supabase RLS access, Supabase-side privileged operations, and no medical SSR/Server Actions/Vercel API payloads/logs/analytics; obtain counsel review before real data and Vercel confirmation if that review requires it |
| **T1** | **RLS/IDOR cross-tenant read or write** from a policy, table, RPC, or family grant error | M | Critical | **P0** | Default-deny, `ENABLE` + `FORCE ROW LEVEL SECURITY`; one canonical verified-JWT identity helper; SQL and hosted PostgREST tests cover tables/RPCs, anonymous/forged claims, and grant/revoke paths |
| **T2** | **Service-role key leakage** into source, Vercel env, bundle, logs, PR build, or browser | M | Critical | **P0** | No production service-role key in Vercel at all; secret scanning; env separation; rotation evidence; controlled Supabase admin plane only |
| **T3** | **OTP bombing, brute force, enumeration, or provider spend abuse** | H | High | **P0** | App/provider rate limits, CAPTCHA, generic responses, MSG91 cap/alerts, lock/disable controls; verify actual configured Supabase behavior rather than asserting undocumented storage/hash/TTL details |
| **T4** | **SIM swap or recycled number account takeover** | M | Critical | **P0** | Phone is a revocable identifier; old-number notice, cooling period, step-up, session revocation, and honest residual-risk disclosure |
| **T5** | **Stolen session or shared-device access** | H | High | **P0** | Refresh rotation/revocation, no sensitive local storage, step-up for high-risk actions, no-store responses |
| **T6** | **Adult/minor authorization failure** | H | High | **P0** | Adult OTP approval, guardian consent/version, age-18 transition, visible revoke, auditable grants |
| **T7** | **Vercel preview exposes real data or an attackable authenticated surface** | M | Critical | **P0** | Separate synthetic Supabase project, preview protection, no production env/secrets, invite-only production, PR/build review |
| **T8** | **Production/preview environment-variable cross-contamination** | M | Critical | **P0** | Explicit Vercel environment inventory; separate project refs and keys; production variables unavailable to previews; deploy-time assertions and artifact scans |
| **T9** | **Untrusted PR/build exfiltrates secrets or source** | M | Critical | **P0** | Protected `main`; no production secrets in PR builds; least-privilege GitHub/Vercel integration; pinned actions; approval required before privileged production deploy |
| **T10** | **GitHub integration or account compromise changes source/deployments** | M | Critical | **P0** | Phishing-resistant 2FA, protected branch, reviewed deployment provenance, least privilege, alerts, revocation/break-glass runbook |
| **T11** | **Function silently runs in default `iad1` rather than required `bom1`** | M | High | **P1** | Set and verify region in Vercel project/config; deployment evidence and runtime-region check; fail review if not Mumbai |
| **T12** | **Vercel CDN caches authenticated HTML/RSC/Server Actions/API/export data, or logs/analytics contain PII** | M | High | **P0** | `Cache-Control: private, no-store` for authenticated HTML, RSC, Server Actions, route handlers/API and exports; test `x-vercel-cache` and `Cache-Control`; scrub logs/analytics; no PII URLs |
| **T13** | **Usage-cost abuse or runaway function/SMS traffic** | M | High | **P1** | Vercel Pro commercial plan, spend alerts and hard limit, quotas/rate limits, MSG91 cap, abuse alerts, tested kill switches |
| **T14** | **Instant rollback restores code but is incompatible with database schema** | M | Critical | **P1** | Expand/contract migrations, migration compatibility notes, pre-deploy checks, deployment rollback drill, forward-fix or tested restore plan; rollback is not schema rollback |
| **T15** | **Backup leak, deletion lag, or failed restore** | M | Critical | **P1** | Supabase managed backups; documented named encrypted-logical-backup runner where used; key custody, retention/deletion disclosure, restore drills and row-count checks |
| **T16** | **Supply-chain vulnerability or malicious dependency/action** | L | Critical | **P1** | Lockfile/`npm ci`, high-severity scanning, actions pinned by SHA, dependency review, minimal build permissions |
| **T17** | **Audit/consent, support, or ops channel leaks/tampering** | M | High | **P1** | Append-only metadata-only audit design, no medical values in alerts, capability-protected ntfy topic, support runbook, periodic review |
| **T18** | **DLT/MSG91 route failure or incident-response failure** | M | High | **P1** | DLT tests before pilot, pause onboarding on failure, severity/runbook rehearsal, notification and key-revocation procedures |
| **T19** | **Revoked, duplicated, or stale invitation restores access or escalates role** | M | Critical | **P0** | Opaque token revocation, phone/target uniqueness, inviter-authority recheck, invalidation on demotion/removal, expiry purge, and hosted replay/concurrency tests |

## 6. Required control checklist

- [ ] **Binary architecture test passes:** public/static Next pages + client-rendered authenticated shell; browser-to-Supabase under RLS; privileged medical operations Supabase-side; no medical SSR, RSC/Server Actions, Vercel API payloads, logs, or analytics. Counsel's written boundary review is recorded before real data; separate Vercel confirmation is obtained if counsel or the applicable terms require it.
- [ ] Supabase tables are default-deny and forced RLS; policies/RPCs share the canonical verified-JWT helper; local multi-user pgTAP and hosted PostgREST forged/replay denial tests pass.
- [ ] No production service-role key exists in Vercel, repo, CI, browser, preview, or artifact. Publishable/anon + user JWT only.
- [ ] Preview/PR builds target a separate synthetic-only Supabase project and are protected from public access.
- [ ] GitHub/Vercel admin and production deploy path have phishing-resistant 2FA, protected `main`, least privilege, and recorded production provenance.
- [ ] Vercel project explicitly uses `bom1`; evidence proves the deployed Function region.
- [ ] Authenticated HTML, RSC, Server Actions, route handlers/API, and exports are `no-store`; tests inspect `x-vercel-cache` and `Cache-Control` with no PII URLs.
- [ ] OTP controls, CAPTCHA, MSG91 spend limits, and a tested disable switch are in place. Vendor OTP storage/hash/TTL behavior is documented only where configuration/evidence confirms it.
- [ ] Vercel logs/analytics, Supabase logs, and alerts are PII-minimized with retention/access reviewed.
- [ ] Supabase managed backups and any named encrypted logical-backup runner have restore evidence; no India-only storage claim is made.
- [ ] Kill switches, incident response, external review, consent/legal, DLT, adult/minor authorization, and data-isolation evidence satisfy `LAUNCH-GATES.md`.

## 7. Residual risks and architecture/legal questions

| ID | Residual risk | Required treatment |
|---|---|---|
| R1 | SMS-only authentication remains vulnerable to SIM swap and coercion | Disclose; revisit TOTP/device binding before public launch |
| R2 | Guardian transition at majority can fail operationally | No public launch with an untested transition for a managed minor |
| R3 | Solo-founder admin plane has limited separation of duties | Phishing-resistant 2FA, audit, protected deploys, and external review; revisit as team grows |
| R4 | Backups and vendor retention may outlive live deletion | Document retention/deletion windows and verify restore/erasure process |
| R5 | MSG91/carriers process phone/OTP material | Minimise fields and review their terms/DPA |
| R6 | **Vercel, Supabase, MSG91, GitHub, CAPTCHA, and backup vendors process data under their own infrastructure and support arrangements. Mumbai Functions + Mumbai Supabase are not a blanket India-residency guarantee.** | DPA, transfer, subprocessor, retention, support-access, and privacy review before real data; counsel must decide the residency/DPDP position |
| R7 | Vercel logs/analytics and build systems may retain metadata outside the intended region | Disable unnecessary collection, scrub fields, set retention/access, and obtain vendor evidence/legal review |
| R8 | Code rollback and database rollback are separate operations | Keep migrations backward-compatible and rehearse the recovery path |
| R9 | Manual health data may be inaccurate | Product must say record-keeping, not diagnosis/advice; not a security control |

## 8. Incident response minimum

**SEV1:** suspected cross-tenant access, service-role/key leak, bulk export, or backup leak. **SEV2:** account takeover, OTP campaign, or RLS defect without known exploitation. **SEV3:** other abuse/availability events.

1. **Contain:** freeze invites/writes or enter maintenance/read-only mode; disable OTP; revoke sessions through the controlled Supabase admin plane; revoke/rotate implicated keys; pause suspicious Vercel deployment and SMS traffic.
2. **Assess:** preserve Vercel deployment/build/function logs, Supabase audit/auth logs, and provider evidence; determine users, actions, and time window without copying health values into tickets. Start the counsel-led incident clock assessment.
3. **Recover:** use Vercel deployment history/instant rollback only when schema-compatible; otherwise forward-fix or restore through the documented backup path. Re-run two-user RLS tests before reopening.
4. **Notify and learn:** use approved, non-medical service notices; involve counsel; write a postmortem within seven days.

Kill switches must exist and be exercised at Gate A: maintenance/read-only mode, invite freeze, OTP disable, session revoke-all, MSG91 key/route disable, and Vercel deployment rollback/pause procedure.

## 9. Regulatory position

- This review makes no DPDP compliance claim. Build notice, consent, erasure, grievance, retention, and incident processes before live data; obtain Indian counsel's review.
- CERT-In applicability, six-hour assessment/reporting, and log-retention obligations require counsel. Do not claim Vercel or Supabase automatically provides 180-day India-only logs; document actual retention, export, access, and location evidence.
- Mumbai placement is a latency and operational choice, not a localisation certification. Vendor DPAs/subprocessors and cross-border support access require review.
- Record-keeping scope avoids medical-device claims; recommendation/diagnostic features require a new review.

*Review trigger: any new data type, role, vendor, deployment path, or before public launch.*
