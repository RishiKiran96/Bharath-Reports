# Bharath Reports — Production Launch Gates (SEC1)

> **Purpose:** Binary, evidence-based gates between three production states. Every item is pass/fail with a named artifact. "Owner" = who executes; "Sign-off" = who verifies evidence. F = Founder, R = independent security reviewer, L = Indian legal counsel, P = external pen-tester/qualified reviewer.
> **Rule:** a gate is either fully green or the state does not advance. Partial passes are failures. No-go conditions (§4) override everything, including founder enthusiasm.
> **Companion:** `docs/security/THREAT-MODEL.md` (threat IDs T1–T15 referenced below).

---

## Gate A — Infrastructure production (synthetic data only)

*Definition of done: the real production stack runs with realistic synthetic data, and every safety mechanism has been exercised at least once.*

| # | Gate item (binary) | Evidence / artifact | Owner | Sign-off |
|---|---|---|---|---|
| A1 | Separate Supabase projects for demo/prod; prod project confirmed in **Mumbai (ap-south-1)**; Pro plan active (daily backups) | Console screenshots + project refs recorded in ops doc | F | R |
| A2 | **RLS enabled + FORCED on every user table; default-deny.** Two-user isolation suite green in CI: user A cannot read/write/delete user B's rows via any table, RPC, or edge function; family-manager cross-access tests cover grant + revoke | CI run link + test file paths; policy list exported from prod DB | F | R |
| A3 | **Service-role key absent from deployable artifact.** Secret scan of built Worker bundle + repo clean; service-role exists only in Supabase server-side config | gitleaks/trufflehog output; `grep` of bundle; wrangler secret list (names only) | F | R |
| A4 | **Dev/fixed OTP is dead in production:** compile-time flag off **and** runtime guard refuses to boot if dev-OTP env is set in prod. Two independent kills, both tested | Boot log showing guard active; test showing prod boot fails with dev flag; test showing no fixed-OTP acceptance | F | R |
| A5 | All secrets in wrangler secrets / Supabase Vault; none in repo, env files committed, or CI logs | Secret inventory doc; CI log spot-check | F | R |
| A6 | **Rate limits + Turnstile** on OTP request and verify: per-phone, per-IP; load test shows 429s and Turnstile challenge before first SMS | Config + load-test output; screenshot of challenge | F | R |
| A7 | **No edge caching/logging of health data:** authenticated/API responses carry `Cache-Control: private, no-store`; cache-bypass rules verified; no PII in URLs/query strings | `curl -I` outputs for every route class; cache-rule export | F | R |
| A8 | **Monitoring without PII:** uptime + error-rate + auth-anomaly alerts to ntfy; topic unguessable; alert bodies contain counts/hashed IDs only | Sample alert payloads; topic-name entropy note | F | R |
| A9 | **Backups + restore drill #1:** age-encrypted pg_dump → B2 runs on schedule; full restore into a scratch project succeeds; timing recorded | Drill log: dump time, restore time, row-count verification, key-storage note | F | R |
| A10 | **Vulnerability/dependency hygiene:** `npm ci` from lockfile; npm audit/OSV scan in CI, fail-on-high; GitHub Actions pinned by SHA; Dependabot/Renovate enabled | CI config + latest scan output | F | R |
| A11 | Admin plane hardened: phishing-resistant 2FA on GitHub, Cloudflare, Supabase, MSG91, B2, registrar; protected branch; deploys only via CI | Console screenshots; branch protection export | F | R |
| A12 | **Kill switches tested:** maintenance mode, OTP disable, session revoke-all, MSG91 key revocation — each executed once against the synthetic deployment | Kill-switch drill log with timestamps | F | R |
| A13 | Smoke suite green on prod infra with synthetic data: register → consent → create profile → add report → add family member (child + adult-with-OTP-approval) → export → delete | Test run artifact | F | R |

**Rollback (Gate A):** revert Worker to previous deployment (Cloudflare deployments) + `git revert`; Supabase migrations reversible or restore from pre-migration dump. Nothing here touches real users.

---

## Gate B — Invited real-data pilot (30–50 invited adults)

*Definition of done: the first real health value can be stored with a defensible safety story. Everything in Gate A re-verified against production, plus:*

| # | Gate item (binary) | Evidence / artifact | Owner | Sign-off |
|---|---|---|---|---|
| B1 | **DLT complete:** Principal Entity registered, header (`BHARPT`/`BHRPTS`) approved, OTP + service templates approved; MSG91 sender chain mapped; end-to-end test SMS received on at least one number each of Jio/Airtel/Vi | PE ID, header, template IDs; test-SMS screenshots with timestamps | F | R |
| B2 | **MSG91 spend controls:** low-balance alert + monthly hard cap configured; per-phone daily OTP cap enforced app-side | Console screenshots; config reference | F | R |
| B3 | **Legal texts live and versioned** (EN/TE/KN): plain-language privacy notice, consent screens (account vs marketing vs channel vs adult-authorization, separately recorded), terms, grievance officer named with published contact, breach/withdrawal procedure. Reviewed by Indian counsel — **labelled as legal review, not compliance certification** | Published URLs; consent-text version IDs stored with each consent row; counsel sign-off email | F + L | R |
| B4 | **Re-auth (step-up OTP) enforced** for: export, account deletion, phone-number change, adding an adult family member. Verified by test, not by reading code | Test run artifact showing challenge + audit events | F | R |
| B5 | **Two-user RLS suite re-run against production** with synthetic accounts, including: cross-tenant denial on every table/RPC, adult-authorization grant/revoke, guardian-child access, revoked-session denial | CI/prod-test run link; exported policy list diffed against Gate A | F | R |
| B6 | **Secrets rotation:** all keys (service-role, MSG91, age backup key, ntfy topic, Turnstile, any CI tokens) minted fresh for pilot; old keys revoked | Rotation log with dates; old-key revocation evidence | F | R |
| B7 | **Restore drill #2 on production backups** (synthetic seed data in prod): restore to scratch project, verify row counts | Drill log | F | R |
| B8 | **Audit trail verified:** every mutation writes an audit event; audit rows contain **no medical values** (schema-enforced); append-only (no update/delete grants) | Sample audit rows; grant list | F | R |
| B9 | **Deletion end-to-end test:** account deletion removes live data (row counts before/after across all tables); backup purge-lag (7-day Pro window + B2 expiry) documented in privacy notice | Test artifact; notice text reference | F | R |
| B10 | **Incident runbook printed and rehearsed:** severity table, kill switches, CERT-In 6-hour assessment step, user-notification templates (service SMS, no medical content), counsel contact | Runbook doc; tabletop-drill note | F | R |
| B11 | **Invite-only enforcement:** signup restricted to allowlisted phone numbers; no public registration path exists | Config + negative test (non-invited number rejected) | F | R |
| B12 | **Qualified human review:** an external security reviewer (not the builder, not the orchestrator) has reviewed auth + RLS + OTP paths and signed off, **or** the founder has signed a written risk-acceptance naming the skipped review. *Recommendation: treat as a hard gate for real health data.* | Review report or signed risk-acceptance | P / F | R |
| B13 | CERT-In applicability opinion obtained from counsel (6-hour reporting, 180-day in-India logs); security-log retention configured to 180 days regardless | Counsel note; log-retention config | F + L | R |
| B14 | Pilot consent provenance: every invited number has a recorded opt-in (source, text version, timestamp) in the **separate** outreach DB — never in the health DB | Outreach consent export sample | F | R |

**Rollback / kill switch (Gate B):** stop inviting (allowlist frozen); maintenance mode + OTP disable; if data-safety issue suspected: revoke all sessions, freeze writes (read-only mode), assess via audit table before reopening. Worst case: delete pilot data with user notification and return to Gate A.

---

## Gate C — Public launch

*Definition of done: open registration. Requires pilot evidence, not just pilot completion.*

| # | Gate item (binary) | Evidence / artifact | Owner | Sign-off |
|---|---|---|---|---|
| C1 | Pilot exit: ≥7-day pilot completed; zero unresolved SEV1/SEV2; metrics reviewed (activation, first report, retention, opt-outs, complaints); complaint rate within pre-set threshold | Pilot report | F | R |
| C2 | **External security assessment** of authz/auth surface (pen-test or qualified review) with findings closed or formally accepted | Report + remediation log | P | R |
| C3 | **DPDP readiness review by qualified lawyer** (notice, consent, erasure, grievance, retention, vendor DPAs with Supabase/Cloudflare/MSG91/B2). Explicitly a readiness review — **no compliance certification is claimed** | Counsel memo | F + L | R |
| C4 | Legal entity decision executed (incorporate or documented sole-proprietor rationale); trademark filed (Class 42) | Filing receipts | F + L | — |
| C5 | Age-18 guardian-transition flow shipped and tested (residual risk R2 closed) | Test artifact | F | R |
| C6 | Data-retention policy automated (not manual): retention jobs run, deletion verified on schedule | Job config + run logs | F | R |
| C7 | Load test at 10× pilot scale: OTP, timeline read, report write within latency budget; rate limits hold under abuse simulation | Load-test report | F | R |
| C8 | Breach-notification templates + Data Protection Board readiness: drafted notices, contact tree, 6-hour assessment rehearsed once more | Runbook v2 + drill note | F | R |
| C9 | Support process hardened: identity-verification procedure that never exposes record data; phone-change high-risk flow (old-number notification + cooling period) tested | Runbook + test artifact | F | R |
| C10 | Threat model re-reviewed against anything learned in pilot; residual-risk list updated | Updated THREAT-MODEL.md | R | F |

**Rollback (Gate C):** close open registration (return to invite-only allowlist) — the system must always be one config change away from Gate B posture.

---

## 4. No-go conditions (any one blocks the associated gate, no exceptions)

**Gate A no-go:**
1. Any RLS isolation test fails, or any user table lacks `FORCE ROW LEVEL SECURITY`.
2. Service-role key present in repo, bundle, CI logs, or client-reachable env.
3. Dev/fixed OTP reachable in a production build by either kill path.
4. Restore drill fails or backups unencrypted.
5. Authenticated responses cacheable at the edge.

**Gate B no-go:**
1. DLT/header/OTP template not approved, or OTP delivery unverified on a real carrier — **never** fall back to a personal SIM or an unregistered route.
2. Any Gate A control regressed (re-run A2–A7 against prod; all must pass).
3. Step-up OTP missing on export/delete/number-change/adult-add.
4. Consent/privacy/grievance texts not live in all three launch languages, or consent records not versioned.
5. Invite-only allowlist bypassable (public signup reachable).

**Gate C no-go:**
1. Unresolved SEV1/SEV2 from pilot, or complaint/opt-out signal above threshold.
2. No external security assessment (C2) — public scale without independent eyes is not acceptable for health data.
3. Age-18 transition unshipped while any managed minor exists in the system.
4. Counsel readiness review (C3) not obtained.
5. Rollback-to-invite-only not demonstrably one config change away.

## 5. Minimal fast path (what may be deferred without weakening isolation or OTP safety)

**Safe to defer past Gate B:** contributor/viewer/emergency-viewer roles; on-device OCR; email magic link for end users; multi-device session-management UI; automated retention jobs (manual is acceptable at 50 users if calendared); Telugu/Kannada marketing pages (consent/legal texts may **not** be deferred); Zoho Mail polish (a working published grievance email is enough); trademark filing (required only at C).

**Never deferrable (the floor):** RLS + two-user tests (A2/B5); service-role hygiene (A3); dual-kill dev OTP (A4); OTP throttling + Turnstile + spend cap (A6/B2); step-up re-auth for destructive/export actions (B4); encrypted backups + restore drill (A9/B7); versioned consent records + grievance contact (B3); PII-free monitoring (A8); invite-only enforcement (B11); kill switches (A12).

*If schedule pressure forces a choice, cut features — never cut a floor item. A smaller product with real data is defensible; a bigger one without the floor is not.*
