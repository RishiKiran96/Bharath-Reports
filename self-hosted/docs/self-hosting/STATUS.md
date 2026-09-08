# Current checkpoint — 2026-09-07, Wave 8

**Continue in `C:/Users/risky/Documents/Project Blue Arrow/self-hosted`.** This is the writable continuation of the sibling self-hosted worktree's B7/F7 checkpoint. The original sibling worktree and dirty parent application remain preserved. No commit, push, deployment or local-service restart. The older `:4101` service still does not serve this continuation.

## Delivered and independently checked

- Functional Diabetes and Hypertension tabs: measurement entry, comparable-unit history/trends, 30/90/all filters, paired BP/pulse, persistence through existing report CRUD and export. No diagnosis or guessed ranges. Fixed same-day ordering, India date-window offset, HbA1c/BP unit mixing, and catalog support for editing vital signs.
- Monthly Free/Plus foundation: authenticated plan/usage endpoint, durable entitlements, expiry/downgrade handling, server family limits, atomic monthly extraction quotas, configurable INR price (unset). Free 3 family links/10 extraction attempts per UTC month; Plus 10/60. Checkout/payment activation is disabled. Saved records/export survive expiry.
- 197 translated common UI keys each in Telugu/Kannada, additional translated care/plan screens, placeholder/key parity checks, synchronized interface-language changes, hydration guard, language controls on login.
- PDF header bug fixed; scanned/long PDFs get actionable messages; extraction attempts bounded; legacy parser runs in an isolated worker with 12-second timeout and memory/page limits. Successful extraction releases the original File reference. No file/object storage added. Provider defaults/allowlist remain inexpensive, no expensive fallback; provider activation/retention unverified.
- Report drafts retained across tab switches; keyboard tab navigation; family modal keyboard behavior; expiration wipes state; exact catalog matches on edit prevent silently replacing test names.
- Nginx templates: separate 15 MiB OCR limit, streamed request bodies, no temp-file buffering, timeout aligned with parser/model. These are templates, not a live nginx validation.
- Migrations 003/004 and explicit grants added. Migration 002 preserved from checkpoint; cryptographic generator update is a forward migration. Runtime subscriptions are SELECT-only; only trusted operator/migration role can provision Plus.

Verification: **75/75 frontend Node tests**, full frontend lint (now includes all lib modules), frontend typecheck and production build passed. **81/81 API tests plus 1/1 migration-004 test**, API typecheck/build passed. API production-dependency audit: zero advisories reported. API tests use PGlite and fake model gateway; they do not prove live PostgreSQL concurrency or live provider behavior. Fresh visual/browser acceptance was not run in this budget-limited continuation.

## Exact next step / remaining gates

1. Preserve/reconcile this continuation into `feat/self-hosted-vps` when the sibling worktree is writable. Do not overwrite its uncommitted changes or reset the parent.
2. Review/apply migrations 002 (if needed), 003, 004 and explicit grants on the synthetic local DB; refresh the local API/web services using the new source after identifying their processes. No real data. Check new flows in browser and run live PostgreSQL role/concurrency probes.
3. Replace/review legacy `pdf-parse@1.1.4` before pilot; verify actual OCR provider terms, retention, model capability and cost. OpenCode Go development-worker access does not establish production OCR rights. Scanned PDFs currently need page photos or manual entry.
4. Founder supplies final monthly price/payment provider before live checkout. Email/SMS/recovery direction, family medical consent/access, erasure, backups/restore, security and production cutover remain launch gates from PLAN.md.

Budget: no active workers. B8 DeepSeek, F8 GLM and T8b GLM finished and were reviewed. T8 Muse failed with HTTP 500 and was replaced by GLM; no premium model fallback. Raw worker logs in `.agent-runs/` are local, gitignored, and must not be published. Future turns should start here and keep briefs/checks bounded.

---

# Historical Astra handoff — 2026-09-06

## Checkpoint — founder UI/UX wave B7+F7 delivered (2026-09-06 night)
- Founder approved wave: compact right-side OCR card + retry, panel-named multi-test reports (e.g. Complete Blood Count) with per-result delete before/after save, PDF upload with non-medical rejection, horizontal Test|Value|Unit rows with catalog auto-fill, unit-mismatch/typo warnings, report editing, tabs (All reports / Family Care / Diabetes CC / Hypertension CC), Family Care (member code, add-by-code, add-new-by-phone, delete, cap 3 + premium note), working trilingual UI (greeting-only localization was the bug), "Export your data" label. Contracts v1.1 written by lead in API-CONTRACT.md (PUT report, memberCode, family link/verify/unlink, PDF OCR, migration 002).
- B7 (DeepSeek V4 Flash) DONE: api/** implemented per v1.1 (migration 002, member codes Crockford8, family endpoints with intent-bound OTP challenges, PUT report, PDF via pinned pdf-parse 1.1.4 + medical heuristic verified on real fixtures), typecheck clean, sequential vitest logs B7-*.log; report B7-report.md with gaps: scratch zz-debug.test.ts to remove, no live-PG check, 15MiB body-limit/proxy note, contract-interpretation columns for lead review. Worker fixed its own cross-user test fixture bug (reserved phone collision).
- F7 (GLM 5.3 Flash) DONE: full UX redesign per brief, lib/i18n/strings.ts English fallback + t() wiring, new client methods (putReport, family, PDF ocr), 54/54 root tests, lint 0 warnings, production build pass; report F7-report.md + string-key inventory F7-strings-keys.txt for translator. Honest gaps: mocked only, v1.1 API lag possible.
- WORKERS EXITED (0 opencode processes). NOTHING COMMITTED/PUSHED/DEPLOYED. Local :4101 still serves the pre-wave build.
- NEXT (lead): 1) review both diffs + resolve B7 contract-interpretation columns + remove zz-debug.test.ts; 2) launch Muse Spark 1.3 Contributor to fill TE/KN in lib/i18n/strings.ts using F7-strings-keys.txt (founder directive: Muse owns translations; canonical test names/units stay English); 3) full verify: root+api typecheck, lint, root tests, api vitest sequential, fresh build; 4) extend browser acceptance for new flows + rerun; 5) guarded-restart local web+API so :4101 serves the new build; 6) founder manual test with synthetic data. Backend note: run migration 002 against local bluearrow-dev-pg before family UI testing.

## R6 browser acceptance + fresh local stack — 2026-09-06 evening (history)
- DeepSeek V4 Flash on OpenCode Go delivered `tests/self-hosted/browser-acceptance.mjs`: standalone Edge/Playwright smoke, six scenarios, all API traffic mocked and external requests denied. Report `.agent-runs/waves/R6-report.md`; screenshots `.agent-runs/browser-smoke/R6/`. Original dirty worktree untouched.
- Covers real authenticated empty/populated mobile widths 320/375/414/768; no-store/unauth redirect; catalog add/backfill/overrides/derived payload; expand/search/delete/export contents; persisted greeting language + hydration/storage hygiene; OCR confirmation/rejection; delayed OCR + delayed logout immediate wipe/no stale drafts.
- Worker fixed mobile action wrapping. Lead additionally allowed `blob:` in **img-src only** for in-memory previews (was a real CSP issue, not merely stale config), removed page-wide overflow clipping and anchored table overflow with `position:relative` on its scroll wrapper. Final screenshots are truly 375/768 pixels wide instead of a hidden oversized capture.
- **Lead independently verified FINAL build + full six-scenario browser run + root 39/39 tests + zero-warning lint + types.** Backend 14/14 API + 14/14 OCR already green; no production backend code changed afterward. Evidence `.agent-runs/waves/R6-final-*`, `R6-lead-browser.log`, `retry2-{api,ocr}-test.log`.
- Found local :4102 still served pre-OCR build (404). Rebuilt API and safely replaced only positively identified local web/API processes; helpers `.agent-runs/local/start-{web,api}.sh`, latest logs `web-r6.log` / `api-r6.log`. **http://127.0.0.1:4101 now serves fresh builds.** Home/login/records/health/ready all 200; records no-store and CSP blob permission verified; unauthenticated OCR now 401 rather than 404.
- OCR credential presence checked without exposing value: configured. Actual upstream extraction remains UNVERIFIED; browser uses fake OCR responses and backend uses FakeOcrGateway. Synthetic images only until provider/privacy approval.
- Next: founder local feature test using updated LOCAL-TESTING.md, then corrections. Server connectivity/deployment, live OCR/provider verification, PostgreSQL concurrency/privileges and real-data gates remain separate. No production changes, commit or push.

## Backend verification unblocked — 2026-09-06 20:51 local (history)
- Founder authorized stopping GlideX services and local audiocpp_server (SillyTavern TTS). All three GlideX services stopped via UAC; startup configuration unchanged. TTS process stopped. Free virtual memory increased to ~13.4 GB; no project/container/production service stopped.
- Lead reran backend suites sequentially with `--maxWorkers=1 --no-file-parallelism`: **API 14/14 PASS** (19s), **OCR 14/14 PASS** (22s). Logs: `.agent-runs/waves/retry2-{api,ocr}-test.log`. This verifies the final fixture cleanup; earlier OOM failures remain historical evidence, not current blockers.
- Combined latest checks: frontend 39/39, API 14/14, OCR 14/14; lint and both typechecks pass. Backend suites use PGlite and fake OCR gateway, not live provider OCR or live PostgreSQL concurrency proof.
- Still pending: final rebuild after cleanup, serve fresh local build, browser acceptance; deploy/connectivity and real-data gates unchanged. Nothing deployed.

## R3–R5 implementation history (memory block since resolved)
- Coding delegated to Muse Spark 1.3 Contributor (R3, provider rate limit interrupted), then DeepSeek V4 Flash (R4/R5), all via OpenCode Go. No premium fallback. R5 completed and stopped.
- Fixed language-only persistence adapter with enum validation; whole-lib/config architecture scan and negative fixtures; explicit per-request AbortSignal now takes precedence in ApiClient (previously overwritten by default getter); OCR cancellation/late-response guards; deliberate OCR test selection preserving lab units/ranges; logout clears local health state before waiting for network; lint warning fixed.
- Backend tests leaked PGlite/Fastify fixtures. Added teardown for every setup including secondary OCR setup and partially failed setup. Lead tightened teardown to drain ALL resources and aggregate errors (a close failure must not strand remaining fixtures).
- **Lead independently ran final code:** root tests **39/39 PASS**, lint PASS (zero warnings), frontend/API typechecks PASS. Evidence `.agent-runs/waves/lead-final-*.log`.
- R4 production build passed with dynamic /login and /records. Subsequent changes were test teardown and captured file-map reference in OCR cleanup; no final rebuild/restart performed. Running :4101 may still serve the older build.
- **NOT green:** backend PGlite suite crashed with `Fatal process out of memory: Zone`; OCR rerun skipped after memory failure. R4 had allocation errors too. After workers exited, laptop had ~734 MiB physical free and ~2 GiB virtual free. No more resource-intensive retries; no apps/containers stopped. Need available RAM/commit headroom before backend rerun, fresh build and browser acceptance. Source/runtime-client tests are not full browser race tests or live provider OCR proof.
- Report: `.agent-runs/waves/R5-report.md`. Deploy and real-data gates remain blocked; no production changes.

## R3 starting context (historical evening notes)
- Founder reaffirmed minimal lead token spend; coding delegated to **OpenCode Go Muse Spark 1.3 Contributor**, no costly fallback. Brief/log/final: `.agent-runs/waves/R3-{muse-brief.md,muse.log,report.md}`. Board entry `r3-integration-repair`.
- W1 Kimi design and W2 DeepSeek wiring delivered; previous Muse backend repair passed OCR 14/14 and API 14/14 individually (PGlite), not evidence of live provider OCR. Catalog counted from module: **125 entries**, not worker-reported 150+.
- Lead reproduced architecture failure on inline language persistence. Approved exact enum/key-only adapter, expanded scan (whole lib + Next config), negative regression tests. Also addressing lint and OCR abort/stale-result protection; guessed OCR catalog mappings require deliberate confirmation.
- Local `/api/v1/health` and `/api/v1/ready` both returned 200 `{status:'ok'}`; web :4101 returned 200. Earlier 404 probes used incorrect paths, not API failure. Running web may be an older build; do not confuse it with verified R3.
- F2 report inspected: browser smoke used mocked API, historical 14/14 tests and dynamic/no-store checks. It does not validate the later OCR/design wave; fresh validation pending. Original failed/awaiting-review runner records retained, not relabeled complete based on reports alone.
- Server connectivity remains blocked from prior check; no remote mutation. Synthetic-only; real-photo OCR requires external-processing/privacy review (PLAN.md R3 decisions).

## Resume context (read this before old HANDOVER.md)
- Founder appointed Astra high-level lead, asked cheap OpenCode Go workers and clear observability. Do not load huge archived conversations into the lead context.
- Canonical repo architecture is ADR-003, **no Supabase at all**. Some old memory incorrectly called Supabase trial canonical; corrected. All older cloud directions are archival.
- Original dirty worktree `C:/Users/risky/Documents/Project Blue Arrow`, branch `agent/reuse-wave-r6`, untouched. New worktree here is `feat/self-hosted-vps` from `7699a0a`; no push/commit/deploy yet.
- New authority: PLAN.md + API-CONTRACT.md. Root legacy HANDOVER/PROJECT and old scripts not executable plan.

## Workers and observation
- Local board http://127.0.0.1:4310, runner tools/agents/run.mjs. Runs/events gitignored under .agent-runs. Board only local status/activity/reports, not raw events/arbitrary files; foreign Host denied.
- F0 (GLM): frontend inventory accepted with corrections. Actual reference uses Supabase browser persisted auth; code existence does NOT prove live E2E. No need to make dirty reference clean.
- O0 (Muse): architecture risks accepted with corrections. Wrong `npm ci --immutable`, migration-on-startup and ambiguous permission suggestions rejected.
- B0 (DeepSeek): worker/supervisor disappeared with no final report; marked failed, not accepted. Runner now captures supervisor diagnostics/retries Windows rename sharing failures. Exact initial failure cause not established.
- B1 (DeepSeek): repeated provider request timeouts; cancelled local worker, failed visibly. Switched to Muse B1b explicitly, no costly model fallback.
- B1b (Muse): backend implementation in `api/**`, separate package/lock.
- F1 (GLM): root Next runtime + /login /records client slice; only own paths.
- O1 (Muse): draft REJECTED for artifact layout, invented env names, misleading preflight and other issues. O2 (GLM) repairing `ops/self-hosted/**` and OPERATIONS.md.
- Completion means awaiting-review. Parent must run tests/review diffs and resolve critical findings before accepting.

## Server / launch blockers
SSH gate `ssh bharathreports 'echo BHARATHREPORTS-OK && hostname && uptime'` timed out. Official skill diagnostics found local alias/key/pin but server unreachable. No live facts collected, no server mutations, no restart. Do not assume the server itself is down; connectivity cause unknown. No blind retries. All ports/capacity/site/DB role assumptions remain unverified.

Real-data launch blocked: SMS/DLT + production provider; family/adult/guardian consent; erasure/recovery; privacy/legal/location decisions; encrypted off-host destination and restore drill; live PostgreSQL concurrency/privilege tests; browser end-to-end and mobile/language acceptance; independent security review; founder approval of staging/cutover.

## Next lead steps
1. Inspect worker reports/status (not entire raw events) and actual diffs.
2. Independent backend review, then actual install/typecheck/test/build + HTTP smoke. PGlite tests are not a substitute for live PostgreSQL concurrency/role tests.
3. Review production env aligns backend loader (currently SESSION_PEPPER and APP_ORIGIN; synthetic mode may be rejected entirely under NODE_ENV=production). Align all docs and ops before claiming readiness.
4. Ensure artifact layout matches compiled outputs and API runtime deps; Linux-built artifact required, Windows node_modules are not deployable proof. Test failure gates, not just shell syntax.
5. Record validation and final gaps here. Preserve original work, leave no undocumented workers/processes. Ask founder only for actual external/production gates.


## Update — local end-to-end stack LIVE (2026-09-06, later)

- Integration bug found and fixed: tsc emits `api/dist/src/` (src+tests included), but every
  contract (package start, systemd unit, packaging/readiness scripts, docs) declared
  `api/dist/server.js`. Corrected consistently to `dist/src/`.
- Local synthetic stack is RUNNING on this machine: Docker PG 17 (`bluearrow-dev-pg`, 5433),
  roles br_migrate/br_runtime per grants template, migrations applied, one invite created.
  API :4102 (dist build), web :4101 (production build, force-dynamic shells).
- Astra end-to-end HTTP smoke through web origin PASSED: login (reserved phone + invite +
  synthetic code), session, self profile (duplicate 409), report create/list/delete, export
  (attachment + no-store), logout 401, audit events clean. See LOCAL-TESTING.md for founder.
- Resend cooldown produced decoy challenges during smoke (by design); corrected test flow.
- Founder gate now: manual feature test + corrections, then fixes, then push-live decision
  (server SSH still unreachable — must be restored before any deployment).
