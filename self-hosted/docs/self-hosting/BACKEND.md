# Backend — synthetic vertical slice (B1)

Status: implemented, **synthetic only. No real SMS, no pilot readiness claimed.**

## Layout (`api/` owns all of this; isolated package-lock)

- `package.json` — pinned: fastify 5.12.3, pg 8.23.0, zod 4.5.4,
  @fastify/cookie 11.1.2, typescript 5.9.2, @types/node 26.4.1,
  @types/pg 8.23.1, tsx 4.23.13, vitest ^4.1.11, @electric-sql/pglite 0.5.8 (dev-only).
  (vitest 5.0.0 pins Node ^22/^24/>=26 and cannot run on Node 25; vitest 4.1.11
  is maintained and supports Node >=24 — resolves the engine warning for release.)
- `src/config.ts` — fail-closed env: DATABASE_URL required; APP_ORIGIN parsed
  via `new URL` and required to be the exact serialized origin (no path/query/
  hash/credentials/trailing slash), https mandatory in production; PORT bounded
  1..65535; APP_MODE synthetic|disabled; OTP_DRIVER disabled|synthetic;
  production rejects synthetic mode/driver and SYNTHETIC_FIXED_CODE (deploy with
  APP_MODE=disabled + OTP_DRIVER=disabled — synthetic dataset + disabled driver,
  never a live-login bypass); SESSION_PEPPER ≥32 chars required in ALL
  environments at startup.
- `src/crypto.ts` — CSPRNG tokens/OTP, HMAC-SHA256 (phone/otp/invite/session),
  timing-safe compare. No home-grown crypto.
- `src/db.ts` — `DbClient/DbPool` interface; pg Pool in production (connect
  timeout 5s, idle 30s, statement/query timeout 10s), PGlite adapter in tests
  only. `withTx` central transaction wrapper. No Map store.
- `migrations/001_init.sql` — app schema `br`: invitations, users (phone_hmac
  unique), otp_challenges, sessions (token_hash unique), persons (one self per
  owner), reports/results, consents, append-only audit_events (+ trigger),
  rate_buckets, schema_migrations journal.
- `migrations/grants-template.sql` — runtime DML-only / migrate-owner split,
  no passwords. `src/migrate.ts` runs standalone (`npm run migrate`); server
  startup NEVER migrates. Runner checks the journal checksum BEFORE executing
  (already-applied + matching → skip; mismatch → hard error), serializes
  concurrent runs with `pg_advisory_lock`, and resolves the migrations dir from
  both source and dist layouts. Advisory-lock/real-role behaviour still needs a
  live Postgres run.
- `src/app.ts` — all `/api/v1` routes per contract; `src/server.ts` binds
  127.0.0.1:4102, `trustProxy` loopback-only (`127.0.0.1,::1`). `clientIp`
  returns framework `request.ip` ONLY — X-Forwarded-For is never read manually,
  so non-loopback clients cannot spoof the rate-limit IP (regression-tested via
  inject `remoteAddress` + spoofed XFF). Nginx must still OVERWRITE XFF.
- `src/operator.ts` — `create-invite`: writes the invite token ONLY to the file
  named by `BR_INVITE_TOKEN_FILE` (mode 0600); nothing secret on stdout/stderr
  or argv. Performs DML only — never schema DDL with runtime credentials; exits
  with guidance if the `br` schema is missing (run migrations with the migrate
  role).
- `src/gateway.ts` — NullGateway (disabled default); CaptureGateway injected by tests.

## Security properties

- CSRF: unsafe methods require exact `Origin === APP_ORIGIN` + JSON content type;
  missing/null/wrong → 401. SameSite=Lax defense-in-depth.
- Cookie `br_session` (localhost exception); production uses `__Host-br_session`
  + Secure. HttpOnly, Path=/, server stores HMAC hash only, expiry + revocation in DB.
- Nginx contract: nginx **overwrites** `X-Forwarded-For` with the single client IP;
  app reads first value only, never chain-appends. `trustProxy` loopback-only.
- No request/body/query/OTP/cookie/phone/clinical logging; generic error envelope,
  5xx redacted; 400/401/404/409/429/503 preserved. All responses `private, no-store`.
- OTP: generic 202 always (fake UUID when denied); HMAC-bound challenge→phone→invite;
  5-min TTL, 5 attempts (persisted on failure, never rolled back), 60s resend
  cooldown, durable per-phone (5/h) / per-IP (20/h) / global (200/h) send caps —
  send buckets commit in their OWN transaction so a failed challenge creation
  still consumes budget; per-challenge verify cap (10/15m, →429) AND durable
  per-IP verify cap (60/15m) applied BEFORE the challenge lookup, so rotating
  arbitrary challengeIds cannot bypass durable limits or drive unbounded DB
  reads; expired challenges for the phone are pruned on each request (bounded
  table growth). Atomic verify (`SELECT … FOR UPDATE`):
  consumed invite re-logs-in only the bound phone, never a second account.
- Fixed code ONLY for +919000000001, non-prod, operator invite required; other
  numbers denied generically even in synthetic mode. Never in HTTP/log output.
- Ownership checked from session on every object op; cross-user → 404 (no leak).
  Strict Zod schemas (unknown fields rejected — no mass assignment); dates must
  be real calendar dates AND not in the future (future DOB/report date → 400).
  Report create is transactional; 31st result → 400 with zero rows persisted.
- Export bounded (50 people / 200 reports) with explicit 400, JSON attachment,
  audited with IDs only.

## Tests (`tests/api.test.ts`, Fastify.inject + PGlite SQL, 14/14 pass on vitest 4.1.11 / Node 25)

Config prod-synthetic rejection; strict APP_ORIGIN parsing (path/query/hash/
credentials/trailing slash) + production-https; PORT bounds; health/ready
no-store; CSRF; OTP enumeration/login/replay/re-login/logout; attempt
persistence + exhaustion; expiry; XFF-spoof IP regression (non-loopback peer);
cross-user R/W/D/export; mass-assignment; real-calendar + future-date
caps/rollback; audit cleanliness.

## Known limits / concurrency caveat

PGlite is in-process: it does NOT prove real concurrent-consume serialization or
lock contention. Real-PG concurrency coverage (parallel verify of one challenge,
`TEST_DATABASE_URL` integration) is **BLOCKED** — no live PG in this environment.
A guarded real-PG suite (dedicated test DB, explicit-name guard, schema
namespace, never drop/reset unknown DBs) is preferable to destructive testing;
none was run here. `SELECT … FOR UPDATE` is written for real PG; treat
double-spend under concurrency and real-role grant enforcement (runtime role
must be denied DDL) as unverified until a live Postgres run occurs.
