# Bharath Reports — Threat Model (SEC1)

> **Status:** Independent pre-production review. Author: security-gates reviewer (SEC1), for orchestrator GPT-5.6 Sol.
> **Scope:** Production target architecture — Next.js on Cloudflare Workers, Supabase Pro (Mumbai) for Auth/Postgres/RLS/backups, MSG91 SMS after DLT, ntfy-based ops alerts, age-encrypted pg_dump backups to Backblaze B2. 30–50 invited adults, manually entered health values, EN/TE/KN.
> **Out of scope:** OCR/images/AI/payments/ABHA (deferred features). Legal compliance certification (nothing here is legal advice or a compliance claim).
> **Method:** asset → actor → boundary → abuse case → ranked threat → mitigation → residual risk. Rankings assume pilot scale (30–50 users) and a solo founder.

---

## 1. Assets (ranked by harm if compromised)

| # | Asset | Why it matters |
|---|---|---|
| A1 | Health record values (test results, conditions, allergies, meds) | Sensitive personal data under DPDP; harm is personal, familial, and reputational; unrecoverable once leaked |
| A2 | Phone numbers (auth identifier + PII) | Account takeover vector; links a person to a health-record account |
| A3 | Family relationship graph (who manages whom) | Reveals dependents, guardianship, family structure; enables targeted social engineering |
| A4 | Session/refresh tokens | Direct account access; phone-first users are rarely security-savvy |
| A5 | Consent & audit records | Legal defence; tampering destroys evidentiary value |
| A6 | Supabase service-role key, MSG91 API key, backup encryption key | Full-breach keys. Service-role bypasses all RLS |
| A7 | Backups (pg_dump → B2) | Complete copy of A1–A5; often the weakest link |
| A8 | ntfy ops channel | Leaks operational metadata; phishing surface if topic name leaks |

## 2. Actors

| Actor | Capability | Likelihood at pilot scale |
|---|---|---|
| **Curious/abusive family member** (most likely attacker) | Physical access to shared devices, knows victim's phone number, may control a dependent's SIM | **High** — this is a family product; the threat is inside the house |
| Malicious invited user | Authenticated, can probe RLS/IDOR/API edge cases at leisure | Medium |
| OTP abuser / SIM-swapper | Bombs OTP endpoints (spend), attempts SIM-swap or social-engineers OTP forwarding | Medium |
| Credential stuffer / botnet | Unauthenticated, high volume | Medium (phone+OTP limits value, but endpoint abuse is free to attempt) |
| Supply-chain attacker | Compromised npm dep, GitHub Action, or build tool | Low probability, high impact |
| Founder error (insider-by-accident) | Full access, no separation of duties possible | Medium — solo founder is the entire admin plane |
| Cloud/provider insider or misconfig | Cloudflare/Supabase/MSG91/B2 | Low, but misconfiguration by founder is Medium |
| Support-scam social engineer | Calls/emails "support" (which is the founder) to extract or reset access | Medium once real users exist |

## 3. Trust boundaries

```
[User browser/PWA] ──TLS──▶ [Cloudflare edge: cache, WAF, Turnstile, logs]
        │                          │
        │                          ▼
        │                   [Next.js Worker] ──▶ [Supabase Auth (OTP verify)]
        │                          │ anon key + user JWT, SET LOCAL app.user_id
        │                          ▼
        │                   [PostgREST/RPC ── RLS ── Postgres (Mumbai)]
        │                          │                    │
        │                          │            [pg_dump → age → B2]  (boundary: backup leaves Supabase)
        │                          ▼
        │                   [Supabase SMS hook ──▶ MSG91 ──▶ carrier/DLT]  (boundary: phone+OTP leave our control)
        ▼
[Founder admin plane: GitHub, Cloudflare, Supabase, MSG91, B2 consoles]
        │
        ▼
[ntfy push topic]  (boundary: ops alerts leave our control — treat as public)
```

Cross-boundary rules:
1. **Service-role key never crosses into the Worker or browser.** Anon key + user JWT only; privileged ops live in Supabase Edge Functions or SQL, never in deployable app code.
2. **Phone number + OTP code cross to MSG91/carrier.** We cannot protect them there; we minimise what else crosses (no name, no context beyond template variables).
3. **ntfy is a public channel.** Topic name is a capability; message bodies carry no PII, no user identifiers, no medical hints.
4. **Backups leaving Supabase must be encrypted before transit** (age key held offline by founder, not in any cloud console).

## 4. Abuse cases (product-specific)

- **AC1 — Silent adult profiling:** Manager adds an adult relative (name, DOB, conditions) without that adult's knowledge. *Control: adult profiles require OTP approval to the adult's own phone before data beyond a placeholder is visible/shared; revoke-access button; audit of authorization events.*
- **AC2 — Guardian overreach after majority:** Child turns 18; guardian retains full access. *Control: age-18 transition flow — access converts to "request re-authorization"; flagged as residual risk for V1 (see R2).*
- **AC3 — Abusive spouse reads timeline via unlocked phone / shared device.** *Control: no persistent "remember me" beyond refresh-token window; re-auth (step-up OTP) for export/delete; prominent sign-out; no health data in notifications.*
- **AC4 — OTP bombing to drain MSG91 balance or harass a phone number.** *Control: per-phone and per-IP rate limits, Turnstile before first SMS, MSG91 spend alerts + hard cap.*
- **AC5 — Export-then-coerce:** Attacker with brief device access exports everything to JSON/CSV. *Control: export requires fresh OTP step-up; export event audited; no export caching at edge.*
- **AC6 — "Support" impersonation:** Attacker emails support asking to "change my number." *Control: documented verification procedure; phone-number change = high-risk event requiring OTP to the OLD number or a cooling period + notification to old number.*
- **AC7 — Deletion-as-harm:** Abuser deletes the victim's records/account. *Control: deletion requires step-up OTP + confirmation; grace window with soft-delete before purge; audit event retained (metadata only).*

## 5. Ranked threats

Rank = Likelihood × Impact at pilot scale. **Bold** = must be closed before real data (see LAUNCH-GATES.md Gate B).

| ID | Threat | L | I | Rank | Primary mitigations |
|---|---|---|---|---|---|
| **T1** | **RLS bypass / cross-tenant read** (policy gap on a new table, `security definer` function, RPC without `SET LOCAL app.user_id`) | M | Critical | **P0** | Default-deny + `FORCE ROW LEVEL SECURITY` on every user table; policy tests with two synthetic users in CI and again against prod; no table ships without a policy test; `security definer` functions allowlisted and reviewed |
| **T2** | **Service-role key leakage** (bundled into Worker, committed, logged) | M | Critical | **P0** | Key never in repo/Worker env; wrangler secret scan of built artifact; gitleaks in CI; separate keys per env; rotation at pilot start |
| **T3** | **OTP abuse: bombing, brute force, enumeration** | H | H | **P0** | OTP hashed at rest, 5-min TTL, ≤5 verify attempts then lockout; per-phone + per-IP request throttles; Turnstile on request; MSG91 spend alert + cap; login endpoint returns identical response for unknown numbers |
| **T4** | **SIM swap / number recycling → account takeover** | M | Critical | **P0** | Treat phone as revocable identifier, not identity proof: notify old number on change, 48h cooling period for number-change, step-up + founder verification path; document residual risk honestly (no Aadhaar/eKYC in V1) |
| **T5** | **Stolen session / shared device** | H | H | **P0** | Short-lived access tokens + refresh rotation; revoke-all on destructive actions; step-up OTP for export/delete/number-change; no health data in localStorage (app shell only; API responses `no-store`) |
| **T6** | **Adult/minor authorization failure** (AC1/AC2) | H | H | **P0** | Adult profiles: OTP approval to the adult's phone before sharing; guardian relationship recorded with consent version; revoke-access always visible; audit every grant/revoke |
| **T7** | **Cloudflare edge caches or logs health data** | M | H | **P1** | Authenticated/API routes: `Cache-Control: private, no-store` + explicit cache-bypass rules; no PII in URLs/query strings; Workers logs scrubbed; review Analytics/Logpush fields before enabling |
| **T8** | **Backup leak or unrecoverable backup** | M | Critical | **P1** | age-encrypted pg_dump → B2; key offline; restore drill before pilot and quarterly; documented backup purge lag after deletion (Pro 7-day window) disclosed in privacy notice |
| **T9** | **ntfy/support channel leakage** | M | M | **P1** | Unguessable topic (capability URL); alert bodies = counts + hashed IDs only; support runbook forbids reading out record data; verify identity via in-app flow, never via email/SMS content |
| **T10** | **Supply chain: malicious/vulnerable dependency or Action** | L | Critical | **P1** | Lockfile + `npm ci`; npm audit/OSV in CI with fail-on-high; pin GitHub Actions by SHA; Dependabot/Renovate; extra scrutiny on Next.js/React auth-adjacent CVEs (cf. recent middleware-bypass class issues); no new dep without founder review during pilot |
| **T11** | **Founder admin-plane compromise or error** (all consoles, one human) | M | Critical | **P1** | Hardware-key/phishing-resistant 2FA on GitHub, Cloudflare, Supabase, MSG91, B2, registrar; no shared logins; break-glass procedure written down; deploys only via CI from protected branch |
| **T12** | **Deletion/export integrity failure** (deletion doesn't actually delete; export leaks across tenants) | M | H | **P1** | Deletion test = end-to-end (row counts before/after, incl. audit metadata policy); export generated server-side per-request, short-lived signed URL, audited |
| **T13** | **Audit/consent tampering or PII-in-logs** | L | H | **P2** | Append-only audit table (no update/delete grants); audit rows exclude medical values by schema design; periodic founder review of sample rows |
| **T14** | **MSG91/DLT route failure or template rejection at launch** | M | M | **P2** | DLT PE + header + templates approved before pilot gate; test SMS to all three carriers represented in pilot list; documented fallback = pause onboarding, never fall back to personal SIM |
| **T15** | **Incident response failure** (no detection, no runbook, missed reporting window) | M | H | **P1** | Severity table + runbook (§8); ntfy alerts on auth anomalies; CERT-In 6-hour reporting clock acknowledged with counsel (see §9) |

## 6. Cross-cutting engineering controls (checklist)

- [ ] **RLS:** every user table has `ENABLE` + `FORCE ROW LEVEL SECURITY`; policies keyed to `app.user_id` set per-transaction; CI test suite proves user A cannot read/write user B's rows through every table and every RPC.
- [ ] **Keys:** service-role only in Supabase server side; artifact scan proves absence from Worker bundle; gitleaks clean; per-env keys; rotation log.
- [ ] **OTP:** hashed, 5-min TTL, attempt cap, throttled, Turnstile-gated; **dev/fixed OTP exists only behind a compile-time flag AND a runtime env guard that refuses to boot in production** (two independent kills).
- [ ] **Sessions:** refresh rotation; step-up OTP for export, delete, number change; revoke-all on those events.
- [ ] **Edge:** `no-store` on all authenticated responses; no PII in URLs; cache rules tested with `curl -I`.
- [ ] **Backups:** encrypted before leaving Supabase; restore drill evidence; purge-lag disclosed.
- [ ] **Observability without PII:** metrics = counts, rates, hashed IDs; ntfy bodies PII-free; audit table append-only and value-free.
- [ ] **Admin plane:** phishing-resistant 2FA everywhere; protected branch; CI-only deploys.

## 7. Residual risks (accepted, documented — not closed in V1)

| ID | Residual risk | Why accepted / when to revisit |
|---|---|---|
| R1 | **SIM swap cannot be fully prevented** with phone-only auth. Mitigations reduce window; a determined attacker with carrier access wins. | No Aadhaar/eKYC in V1 by design. Revisit before public launch (Gate C): consider TOTP option or device binding. |
| R2 | **Age-18 guardian transition** is a manual/flagged flow in V1; a guardian may retain access past majority. | Pilot users are invited adults managing dependents; transition flow ships before any pilot child approaches 18. Hard requirement before public launch. |
| R3 | **Solo founder = no separation of duties.** Founder can read anything via console; only compensating controls are 2FA, audit of admin actions, and the external review recommendation. | Structural at this scale. Revisit at first hire or public launch. |
| R4 | **Backup purge lag:** deleted accounts persist in encrypted backups until the 7-day Pro window (and B2 object expiry) elapses. | Disclosed in privacy notice; deletion is "live-system immediate, backup within N days." |
| R5 | **MSG91/carrier sees phone number + OTP.** Unavoidable with SMS OTP. | Minimised to template variables only. |
| R6 | **Cloudflare/Supabase process Indian health data under their own terms;** cross-border support access by those vendors is outside our control. | Mumbai region chosen; vendor DPAs reviewed at Gate B; honestly disclosed. |
| R7 | **Manual-entry data is unverified;** a user can store wrong values and later act on them. | Product positioning (record-keeping, not advice) + UI disclaimer; not a security control. |

## 8. Incident response (minimum viable)

**Severity:**
- **SEV1** — confirmed or suspected cross-tenant read, service-role/key leak, bulk export by attacker, backup leak.
- **SEV2** — single-account takeover, OTP abuse campaign, RLS policy found missing (no evidence of exploitation).
- **SEV3** — everything else (spam, single failed-probe noise, availability blips).

**Runbook (SEV1/SEV2):**
1. **Contain (≤1h):** kill switch — maintenance mode on Worker; disable OTP sending (revoke MSG91 key if implicated); revoke all sessions (`auth.admin` sign-out-all) if tokens implicated; rotate any suspect key immediately.
2. **Assess (≤6h):** query audit table + Supabase logs + Cloudflare logs for scope (which user IDs, what actions, what window). Start the CERT-In clock assessment now (see §9).
3. **Notify:** affected users by SMS (service template, no medical content); for SEV1, plain-language notice of what happened, what data, what to do.
4. **Recover:** restore from backup only after root cause fixed; re-run two-user RLS suite before reopening.
5. **Postmortem (≤7d):** written, blameless, feeds back into this threat model.

**Kill switches (must exist and be tested at Gate A):** maintenance mode; OTP disable; session revoke-all; MSG91 key revocation; site-wide read-only mode.

## 9. Regulatory uncertainty (honest position — not legal advice)

- **DPDP Act 2023 / Rules 2025:** phased commencement; current planning assumption is most operational obligations effective ~May 2027, but provisions can be notified earlier and the Data Protection Board is operational. We build consent/notice/erasure/grievance now because retrofitting onto live health data is worse. **This document does not claim DPDP compliance.**
- **CERT-In directions (2022):** 6-hour incident reporting and 180-day in-India log retention apply to a broad set of entities; whether and how they bind a sole-proprietor SaaS at pilot scale is **uncertain — get a one-hour opinion from Indian counsel before Gate B**, and keep security logs 180 days in-India regardless (cheap, and Supabase Mumbai + local export satisfies it).
- **Data residency:** DPDP does not impose general localisation (cross-border transfer is blacklist-based), but health-data-specific rules and state expectations keep evolving. Mumbai region + encrypted B2 backups is a defensible posture, not a certified one.
- **CDSCO:** record-keeping only; any future interpretation/recommendation feature triggers medical-device reassessment. This is a product-scope guardrail, not a certification.
- **Action:** Gate B requires a named grievance contact and counsel-reviewed notice/consent texts; Gate C requires a formal DPDP readiness review by a qualified lawyer. Engineering controls in §6 are verifiable facts; legal texts are professional advice and are labelled as such.

---

*Review trigger: any new data type, any new actor role (contributor/viewer/emergency), any new vendor, or before Gate C — whichever comes first.*
