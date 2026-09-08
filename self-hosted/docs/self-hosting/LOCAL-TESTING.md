# Local end-to-end test guide (founder)

Everything runs on this machine with synthetic data only. Real SMS is intentionally not wired.

## Open the app

For the active continuation stack, open **http://127.0.0.1:4301** (web) and use this address exactly; the older `:4101` process is stale for this checkpoint.

**http://127.0.0.1:4101** — use exactly this address (not `localhost`); the app checks the exact origin for security.

## Sign in (synthetic)

1. Phone: **+91 90000 00001** (type `9000000001`)
2. Invite code: open the file
   `BlueArrow-agent-worktrees/self-hosted-vps/.agent-runs/local/invite-token.txt`
   and paste its contents as the invite code.
3. You'll be asked for a 6-digit code. Open `api/.env` in the same worktree and find
   `SYNTHETIC_FIXED_CODE=…` — that is your code. (No SMS is sent; this stands in for it.)

Rate limits are real, so don't spam: max 5 codes per hour per phone, 60s between sends,
5 wrong-code attempts per challenge. If you lock out, wait — or ask me to reset the buckets.

## What to test (product features)

- Sign in → session; sign out (top-right) and sign back in — your data persists
- Self profile: create once (name, DOB, consent tick); second attempt is correctly refused
- Reports: open the add form; Today is preselected. Search the 125-test catalog, deliberately select a test, check unit/reference-range backfill, and override with the printed lab values as needed. Add multiple rows; title is derived from selected tests.
- Reports table: expand a row; search by test/name/date/lab; verify a no-results search; delete a synthetic report.
- Greeting language: select EN/TE/KN and reload; only this language preference may persist in browser storage, not health data.
- Add by photo: use **synthetic lab-page images only**. Review extracted drafts and explicitly select every test before saving; keep printed lab units/ranges. Non-report images should be rejected. Photo reading requires the configured external OCR gateway; a missing key must show an unavailable-service error rather than fake success.
- While a photo is being read, sign out: medical records/previews should clear without waiting for the logout response.
- Export: downloads one JSON with people + reports.
- Re-login: same phone + invite = same account (no duplicate).

OCR sends images to an external gateway/model. Local memory-only processing is NOT a guarantee of upstream non-retention. Do not use real health reports before provider processing/retention/privacy gates are reviewed.

## Not built yet (expected gaps, not bugs)

- Family/dependent profiles, adult consent links, guardian flow — next build wave (needs your
  consent-design decisions)
- Report *editing*, summary card, account deletion, full TE/KN UI translations, FHIR export (local list search and greeting-language switching are implemented)
- Real SMS delivery (MSG91/DLT) — separate gate
- Medical values are stored as text; no interpretation (by design, regulatory)

## For the operator (me) — restart helpers

```sh
# DB (disposable local container)
docker start bluearrow-dev-pg
# API + web (logs in .agent-runs/local/)
nohup bash .agent-runs/local/start-api.sh > .agent-runs/local/api.log 2>&1 &
nohup bash .agent-runs/local/start-web.sh > .agent-runs/local/web.log 2>&1 &
```

DB: local Docker `bluearrow-dev-pg` (port 5433). Roles: `br_migrate` owns schema, `br_runtime`
is DML-only — same split as the production template. `api/.env` holds local-only credentials and
is gitignored. The container is disposable; nothing here is production data.

## After testing

Send corrections as a list (e.g. "report date should default to today", "add family member
button does nothing"). I'll triage into build tasks and re-run this stack for your retest before
any push to the live server.
