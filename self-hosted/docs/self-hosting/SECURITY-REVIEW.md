# Backend Security Review — B2 (independent)

Reviewer: GLM 5.3 Flash (not original author). Scope: `api/**`, backend docs.
Verification actually run in this environment: `npm run typecheck` (clean),
`npm test` (vitest 4.1.11, **14/14 passed** on Node 25.1.0), `npm run build`
(clean), `npm audit --omit=dev` (**0 vulnerabilities**). PGlite-embedded tests
only; **no real Postgres was available** — see Blocked gates.

Severity-ordered findings:

## High — none open

## Medium — resolved this pass

1. **Rate-limit IP spoof via manual XFF read** (`src/app.ts`). `clientIp()`
   manually read the first `X-Forwarded-For` value, bypassing Fastify's
   loopback-only `trustProxy`: any direct client could set an arbitrary
   rate-limit identity. Resolved: `clientIp()` now returns framework
   `request.ip` only; regression test injects `remoteAddress: 10.9.9.9` with
   spoofed XFF and asserts the durable bucket keys use the peer IP, never the
   header. Ops must still ensure nginx OVERWRITES (not appends) XFF.
2. **Verify limits keyed only by client-supplied challengeId** (`src/app.ts`).
   Added a durable per-IP verify cap (60/15m) executed BEFORE the challenge
   lookup, so rotating arbitrary UUIDs can neither evade durable limits nor
   drive unbounded DB reads/writes.
3. **Send-rate buckets rolled back on failure** (`src/app.ts`). OTP-request
   rate buckets now commit in their own transaction, so failed challenge
   creation still consumes budget (no free retries on error paths).
4. **Invite token printed to stdout by operator helper** (`src/operator.ts`).
   Token is now written only to the file in `BR_INVITE_TOKEN_FILE` (mode
   0600); stdout shows invite id + file path only; no token/phone on stdout,
   stderr, or argv. Helper no longer executes DDL with runtime credentials —
   it exits with guidance when the `br` schema is missing.
5. **Migration runner re-executed SQL before checking journal, unserialized**
   (`src/migrate.ts`). Now checks `schema_migrations` checksum BEFORE applying
   (skip on match, hard-fail on mismatch) and takes `pg_advisory_lock(918273645)`
   to serialize concurrent runs. Migrations dir resolves from both source and
   `dist/` layouts (previous build would not find `migrations/`).

## Low — resolved this pass

6. **Weak APP_ORIGIN validation** (`src/config.ts`): regex allowed credentials,
   odd serializations. Now parsed with `new URL`, must equal its serialized
   origin, no path/query/hash/credentials; https required in production.
   Covered by new tests.
7. **PORT unbounded above 65535** (`src/config.ts`): now 1..65535 (tested).
8. **Future dates accepted** (`src/schemas.ts`): real-calendar check now also
   rejects future dates (DOB/report date) — tested.
9. **No pool timeouts** (`src/db.ts`): pg Pool now sets connect 5s, idle 30s,
   statement/query timeout 10s (config only; behavior not observable under
   PGlite).
10. **Test tooling engine mismatch**: vitest 5.0.0 excludes Node 25
    (`npm view` verified: `^22.12 || ^24 || >=26`). Pinned `vitest ^4.1.11`
    (maintained V4 line, engines `>=24`); all tests pass on Node 25.1.0.
    Release gate must still run on a supported Node per engines.

## Unresolved / explicitly flagged (not fixed)

- **Real-PG verification BLOCKED**: concurrency (parallel verify of one
  challenge — double-session/double-invite-consume), advisory-lock behavior,
  and grants-template enforcement against a real runtime role are unverified.
  PGlite is in-process and proves none of these. No `TEST_DATABASE_URL` suite
  was added: without a live PG a guarded suite (dedicated DB, explicit-name
  guard, no drop/reset) could not be exercised; flagged rather than shipped
  dead code.
- **Concurrent verify lock ordering** is designed (challenge row locked first,
  then invite, then user, all `FOR UPDATE` in one transaction) but real
  contention behavior is unproven — same blocked gate.
- **Production APP_MODE**: production rejects `synthetic` outright. Safe
  deploy is `APP_MODE=disabled` + `OTP_DRIVER=disabled` (no synthetic dataset,
  no live-login bypass). This differs from a plan variant suggesting synthetic
  dataset with disabled driver; ops must be told the fail-closed choice.
- Embedded tests necessarily use direct DB fixture inserts (second user,
  forged session) rather than a full second synthetic login, because the
  synthetic driver supports only the reserved phone. Isolation assertions run
  through real HTTP auth (real cookies), but the fixtures are not
  production-reachable paths; noted rather than hidden.
- Statement/connect timeouts and `pg_advisory_lock` are code-config only here;
  not exercised without real PG.

## Blocked gates

- Real-Postgres concurrency + grants integration suite (needs `TEST_DATABASE_URL`).
- Release-critical Node version matrix (vitest engines now satisfiable; not run here).

**Not a claim of production readiness.** The system is a synthetic vertical
slice: no real SMS gateway, no live Postgres proof, no pilot traffic.
