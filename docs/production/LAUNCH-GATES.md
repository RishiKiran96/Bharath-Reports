# Bharath Reports — Production Launch Gates (SEC2)

> **Purpose:** Binary, evidence-based gates between three production states. Every item is pass/fail with a named artifact. **Owner:** F = Founder, R = independent security reviewer, L = Indian legal counsel, P = external pen-tester/qualified reviewer. Partial passes are failures; no-go conditions override enthusiasm.
> **Companion:** `docs/security/THREAT-MODEL.md` (SEC2).

## Architecture floor — applies to every gate

Vercel DPA Schedule 1 §6 currently prohibits sensitive or special-category data in Customer Data. Medical records are therefore **prohibited from the Vercel processing plane absent explicit written contractual approval**. Vercel Pro and `bom1` do not waive this restriction.

The required design is: public/static Next pages plus a client-rendered authenticated shell; the browser uses the Supabase publishable/anon key and user JWT to call Supabase directly under RLS; privileged medical operations are Supabase-side. Medical data must not enter Vercel SSR/RSC, Server Actions, route/API payloads, build output, logs, or analytics. A binary architecture test is required for synthetic infrastructure; counsel's written boundary review—and separate Vercel confirmation if that review requires it—is required before real data.

Mumbai Function + Supabase placement is a latency choice, not an India-residency guarantee. Vercel, Supabase, GitHub, MSG91, CAPTCHA, and backup vendors may process data through their own infrastructure, subprocessors, and support arrangements; DPA/privacy review is mandatory.

---

## Gate A — Infrastructure production (synthetic data only)

*Definition of done: the Vercel/Supabase stack runs safely with realistic synthetic data and every safety mechanism has been exercised.*

| # | Gate item (binary) | Evidence / artifact | Owner | Sign-off |
|---|---|---|---|---|
| A1 | **Vercel Pro** is active for commercial production; Hobby is not used because official Hobby terms are non-commercial. Project uses the exact founder-approved app hostname and explicitly enforces Function region `bom1` (not default `iad1`) | Billing/project screenshots; project config; deployed-region evidence | F | R |
| A2 | Preview and PR deployments use a separate synthetic-only Supabase dev project. Preview protection is enabled; no preview receives production secrets, tokens, records, or service-role key | Vercel environment inventory; dev project ref; protected-preview negative test | F | R |
| A3 | **Binary medical-plane architecture test passes:** public/static pages and client-rendered auth shell; browser-to-Supabase under RLS; privileged medical operations Supabase-side; no medical SSR/RSC, Server Actions, Vercel API payloads, logs, or analytics | Synthetic test report covering source/build, network fixtures, route payloads, and log/analytics fixtures | F | R |
| A4 | **RLS enabled + FORCED on every user table; default-deny.** Clean hosted-dev migration succeeds; role/owner/grant introspection confirms `app_backend` is `NOLOGIN NOINHERIT BYPASSRLS` with no members; SQL isolation plus real PostgREST/JWT tests deny cross-family, forged/anonymous/wrong-role claims, mismatched phone, revoked/expired/stale invites, and unauthorized RPCs | Hosted-dev migration log; introspection export; HTTP + pgTAP reports; policy export | F | R |
| A5 | **No production service-role key exists in Vercel at all**—nor repo, CI, browser, preview, or deployable artifact. Runtime uses publishable/anon key + user JWT only | Secret scan and artifact scan; Vercel variable inventory (names only); rotation record | F | R |
| A6 | Production/preview variables are isolated; untrusted PR builds cannot access production data or secrets. GitHub/Vercel integration is least-privilege and production deploys have reviewed provenance | Environment matrix; PR negative test; integration settings; deployment provenance record | F | R |
| A7 | GitHub and Vercel admin/deploy paths have phishing-resistant 2FA; `main` is protected; production deploy requires reviewed merge/approval and records commit-to-deployment provenance | 2FA/admin screenshots; branch-protection export; deployment record | F | R |
| A8 | OTP request and verification have evidence-backed per-phone/per-IP limits, generic enumeration responses, provider-neutral CAPTCHA (Supabase-supported Turnstile or hCaptcha), and a tested OTP disable switch. Do not assert OTP storage/hash/retry TTL without configuration evidence | Config/test output; 429 and CAPTCHA test; disable-switch drill | F | R |
| A9 | Authenticated HTML, RSC, Server Actions, route handlers/API, and exports are `Cache-Control: private, no-store`; Vercel CDN behavior is tested with `x-vercel-cache` and `Cache-Control`; no PII is placed in URLs/query strings | `curl -I`/browser test matrix for each route class; sanitized output | F | R |
| A10 | Vercel logs/analytics, Supabase logs, build output, and alerts contain no medical data, OTPs, tokens, or unnecessary PII; retention and admin access are reviewed | Redacted samples; field/retention/access review | F | R |
| A11 | Supabase managed backups are enabled/documented. Any encrypted logical backup has a named runner, owner, schedule, key custody, destination, retention, and restore procedure; **restore drill #1 succeeds** | Backup settings; runner/runbook; drill log with row-count verification | F | R |
| A12 | Dependency and build hygiene passes: lockfile install, high-severity scan, pinned Actions, dependency review, and least-privilege build permissions | CI config + latest scan output | F | R |
| A13 | Vercel usage-cost controls are active: spend alerts and hard limit, plus function/traffic quotas; MSG91 has separate spend controls | Console evidence; alert test; abuse simulation | F | R |
| A14 | Kill switches are tested: maintenance/read-only mode, invite freeze, OTP disable, revoke-all sessions, MSG91 key/route disable, and Vercel deployment pause/instant rollback procedure | Timestamped drill log | F | R |
| A15 | Synthetic smoke suite is green: invite/register → consent → profile → report → family member (child + adult approval) → export → delete | Test run artifact | F | R |

**Rollback (Gate A):** use Vercel deployment history/instant rollback only when database schema is compatible. Otherwise forward-fix or use the documented Supabase backup/restore path. Rollback does not roll back schema. Nothing here uses real records.

---

## Gate B — Invited real-data pilot (30–50 invited adults)

*Definition of done: the first real health value can be stored with a defensible safety, contractual, and legal story. Re-run relevant Gate A controls against production.*

| # | Gate item (binary) | Evidence / artifact | Owner | Sign-off |
|---|---|---|---|---|
| B1 | **DLT complete:** principal entity, header, OTP/service templates, MSG91 sender chain, and carrier delivery tested on Jio, Airtel, and Vi | IDs, template approvals, timestamped test-SMS evidence | F | R |
| B2 | MSG91 low-balance/monthly hard cap and app-side per-phone daily OTP cap are active; Vercel spend alerts/hard limit remain active | Console/config evidence; alert test | F | R |
| B3 | Privacy notice, terms, grievance contact, consent and withdrawal flows are live/versioned in EN/TE/KN; account, marketing, channel, and adult authorization consent are separately recorded and counsel-reviewed | Published URLs; consent version samples; counsel sign-off | F + L | R |
| B4 | **Vercel contract/data-plane review:** binary architecture test still passes; no medical SSR/Server Actions/Vercel API/log/analytics path exists; counsel confirms in writing that the boundary satisfies the applicable terms and identifies whether separate Vercel confirmation is required. Obtain that confirmation if required | Counsel review, any required vendor response, and current test artifact | F + L | R |
| B5 | Step-up OTP is enforced and tested for export, deletion, phone-number change, and adding an adult family member | Test artifact with challenge and audit events | F | R |
| B6 | Two-user RLS suite is re-run against production with synthetic accounts: every table/RPC, family grant/revoke, adult authorization, guardian-child access, and revoked-session denial passes | CI/prod-test link; policy diff | F | R |
| B7 | Adult/minor authorization is tested: adult approval before sharing, versioned guardian consent, visible revoke, and age-18 re-authorization path | End-to-end tests and authorization records | F | R |
| B8 | Keys are rotated for the pilot; old MSG91/CAPTCHA/CI/backup/ntfy keys are revoked. **There is no production service-role key in Vercel to rotate or deploy.** | Rotation/revocation log | F | R |
| B9 | **Restore drill #2** succeeds from Supabase managed backup and/or the documented named encrypted-logical-backup runner into a scratch project; retention and deletion lag are disclosed. No storage vendor is claimed to be India-only | Drill log; row counts; privacy-text reference | F | R |
| B10 | Every mutation has an append-only audit event; audit rows are schema-enforced to contain no medical values; export/delete events are present | Sample rows; grants/schema review | F | R |
| B11 | Deletion is tested end-to-end across all live tables; backup purge/retention behavior is documented without unsupported TTL assumptions | Before/after counts; vendor evidence; notice reference | F | R |
| B12 | Incident runbook is printed and rehearsed: severity, containment, Vercel deployment pause/rollback, Supabase session/key actions, provider notifications, counsel escalation, and approved non-medical user notices | Runbook + tabletop note | F | R |
| B13 | Invite-only enforcement is real: allowlisted numbers only; no public registration bypass | Config + negative test | F | R |
| B14 | External security reviewer has reviewed auth, RLS, OTP, preview isolation, and the medical-plane architecture (or founder signs explicit risk acceptance for a skipped review) | Review report or signed risk acceptance | P / F | R |
| B15 | Counsel has provided the required privacy/vendor processing and residency/transfer opinion, including Vercel, Supabase, GitHub, MSG91, CAPTCHA, and backup subprocessors; CERT-In applicability/log duties are addressed | Counsel memo; vendor/DPA record | F + L | R |
| B16 | Every invited number has separate outreach consent provenance (source, text version, timestamp), never health data in the outreach DB | Export sample | F | R |

**Rollback / kill switch (Gate B):** freeze invites; enter read-only/maintenance mode; disable OTP; revoke sessions; pause Vercel deployment and SMS traffic. Reopen only after root cause, schema-compatible deployment recovery, and two-user RLS tests pass. Worst case, delete pilot data with notice and return to Gate A.

---

## Gate C — Public launch

*Definition of done: open registration is permitted only after pilot evidence, not merely pilot completion.*

| # | Gate item (binary) | Evidence / artifact | Owner | Sign-off |
|---|---|---|---|---|
| C1 | At least seven-day pilot completed; no unresolved SEV1/SEV2; activation, retention, opt-outs, complaints, and abuse metrics are within preset thresholds | Pilot report | F | R |
| C2 | External security assessment covers authz, RLS, OTP, exports, preview/build supply chain, Vercel deployment controls, and data-plane architecture; findings closed or formally accepted | Report + remediation log | P | R |
| C3 | Qualified lawyer completes DPDP/privacy readiness review: notice, consent, erasure, grievance, retention, incident handling, and vendor DPAs/transfers. No compliance certification is claimed | Counsel memo | F + L | R |
| C4 | Legal-entity decision and trademark actions are documented | Filing/decision evidence | F + L | — |
| C5 | Age-18 guardian transition is shipped and tested while any managed minor exists | Test artifact | F | R |
| C6 | Retention/deletion jobs are automated and verified; vendor backup purge lag remains disclosed | Job config + run logs | F | R |
| C7 | Load/abuse test at 10× pilot scale: OTP, Supabase reads/writes, Vercel static/client shell, rate limits, and spend controls hold | Load-test report | F | R |
| C8 | Breach-notification templates, contact tree, and counsel-led incident assessment are rehearsed again | Runbook v2 + drill note | F | R |
| C9 | Support identity verification and high-risk phone-change flow are tested without exposing record data | Runbook + test artifact | F | R |
| C10 | Threat model is re-reviewed against pilot findings and any new vendor/data/deployment path | Updated `THREAT-MODEL.md` | R | F |

**Rollback (Gate C):** close registration and return to invite-only Gate B posture in one configuration change. Use Vercel instant rollback only when schema-compatible; otherwise forward-fix or restore through the documented Supabase path.

---

## 4. No-go conditions

Any one blocks the associated gate.

**Gate A:**
1. Medical-plane architecture test fails or medical data reaches Vercel SSR/RSC, Server Actions, API payloads, logs, or analytics. (Counsel/vendor review is a Gate B requirement, not a blocker for synthetic-only Gate A.)
2. Any RLS isolation test fails or any user table lacks `FORCE ROW LEVEL SECURITY`.
3. A production service-role key appears in Vercel, repo, CI, browser, preview, or artifact.
4. Preview can access production data/secrets, or an untrusted PR can obtain them.
5. `bom1` is not explicitly configured and evidenced; Function falls back to `iad1`.
6. Authenticated route/export responses are cacheable, or PII appears in URLs.
7. Restore drill fails, cost hard limit/spend alerts are absent, or required kill switches are untested.

**Gate B:**
1. DLT/MSG91 delivery is not approved and tested on real carriers; never use an unregistered fallback.
2. Any Gate A architecture, RLS, service-role, preview-isolation, no-store, or cost control regresses.
3. Counsel's written Vercel-boundary/privacy/DPA review is missing, or any vendor confirmation that review requires has not been obtained.
4. Step-up auth, adult/minor authorization, consent/versioning, invite-only enforcement, or restore evidence is missing.
5. External review is absent without an explicit written risk acceptance; recommendation remains to treat it as hard.

**Gate C:**
1. Unresolved SEV1/SEV2, unacceptable pilot complaints/opt-outs, or no independent security assessment.
2. Age-18 transition is unshipped while a managed minor exists.
3. Counsel privacy/readiness review is missing.
4. Return to invite-only is not demonstrably one configuration change away.

## 5. Minimum floor — never defer

RLS + two-user denial; no production service-role key in Vercel; the binary medical-plane architecture test; preview isolation; protected `main` and deploy provenance; explicit `bom1`; provider-backed OTP throttling/CAPTCHA/spend cap; step-up auth; `no-store` and Vercel CDN-header tests; PII-free logs/analytics; Supabase backups + restore drill; versioned consent/grievance; adult/minor authorization; invite-only enforcement; kill switches; incident response; counsel DPA/boundary review (plus vendor confirmation if required) before real data; and external review before public launch.

*Review trigger: any new data type, role, vendor, deployment path, or before public launch.*
