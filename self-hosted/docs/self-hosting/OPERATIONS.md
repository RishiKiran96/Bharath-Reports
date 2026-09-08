# OPERATIONS — offline deployment preparation (O1, repaired)

Status: templates + offline validation only, NOT executed on any host. Ports 4101/4102/4110 PROPOSED, unverified (SSH gate blocked 2026-09-06). **All live validation is blocked** until D1 founder approval. No real data.

## Canonical release layout
```
/opt/bluearrow/releases/<id>/
  RELEASE_ID, manifest.json (per-file sha256, lockfile hash, git revision)
  web/server.js              # Next standalone entry (working dir root)
  web/.next/static/          # Next static INSIDE the standalone serving root
  web/public/
  api/dist/src/server.js         # Fastify API entry
  api/dist/src/migrate.js        # migration runner (operator-invoked ONLY)
  api/node_modules/          # PRODUCTION deps only, installed on Linux
  api/package.json, api/package-lock.json  # pinned lockfile, hash in manifest
  api/migrations/*.sql
```
`current` symlink → chosen release. Never mutate a packaged release; republish under a new id.

## Controller (this machine)
Packaging and builds MUST run on Linux matching the target CPU/Node — never copy Windows node_modules to Linux. `package-artifact.sh` hard-fails on non-Linux hosts. `FIXTURE_TEST_ONLY=1` is the ONLY bypass, marks the artifact `.fixture-…/FIXTURE-ONLY-NOT-DEPLOYABLE`, and readiness rejects it; there is no deployed bypass.
Guarantees: release-id validation, refuses existing destination (no merge/overwrite), no recursive input/output, production-only npm ci install, staged filename scan for env/key material (fails BEFORE success), sha256 manifest, no deletes — failed packages stay as `.incomplete-<id>` for inspection. Never includes `.env`, keys, worker logs; env stays in `/etc/bluearrow/*` (0600 root:root).

## Offline checks (the ONLY claim these support)
- `preflight-offline.sh template-lint` — repo template lint. Placeholders are EXPECTED here.
- `preflight-offline.sh release-readiness <dir>` — concrete gate: rejects placeholders, missing entrypoints/dirs, env/key files, fixture artifacts, bad ids, manifest hash mismatch. **Passing this says nothing about a host; no production-ready claims from static checks.**
- `ops/self-hosted/tests/fixture-tests.sh` — 16 offline fixtures (valid layout, missing node_modules, invalid id, existing output, .env, placeholders, tamper, incomplete-preservation, sticky confirmation).
- `inspect-only.sh` (approved session only) — compact exit statuses only. Dumps NO `nginx -T`, no process command lines. Fails closed if `ss`/`systemctl`/`nginx` missing; exact port-match detection; "tool unavailable" is never reported as "port free". Requires 4101/4102/4110 exact-match verification.

## Deploy procedure (D1; manual, ordered, founder-approved)
1. Founder approval + ownership/paths confirmed. **Deploy lock**: a single named operator per window; concurrent changes to `/opt/bluearrow` or nginx forbidden.
2. Test on isolated staging listener (`nginx-staging-localhost.conf`, 127.0.0.1:4110) first; apex coming-soon untouched. Additive staging changes only; verify existing vhost behavior after any include.
3. Transfer artifact (tar of release dir), verify `manifest.json` hashes on the host with `sha256sum -c`-style comparison before any cutover. Owner `bluearrow:bluearrow`, dirs 0750, files 0640.
4. Preflight on host: exact ports free (incl. 4110), `nginx -t` exit 0, disk space.
5. Env files root-placed 0600; no secrets in commands or shell history.
6. Migrations: run `node dist/src/migrate.js` ONLY as an operator invocation with a SEPARATE least-privilege migration role (schema grants, no runtime role). Check forward compatibility of prior release with new schema BEFORE switching `current`; never auto-run down migrations. Rollback = repoint `current` to prior immutable release; if schema moved forward incompatibly, rollback is blocked — record before migrating.
7. Cutover: symlink swap + service start. Restart behavior: units use `Restart=on-failure` with `StartLimitBurst` — bounded retries, then give up for operator inspection; no unbounded crash-looping on a shared host.
8. Approval boundaries: any restart/reload/service removal on production is founder-confirmed manually. NO script here automates it; scripts contain no systemctl/nginx mutation commands.
9. `/records` and `/login` also have `access_log off` (URIs are sensitive), not only `/api/v1`.

## Nginx notes
`location ^~ /api/v1/` (an external regex location can never override it), shared `bluearrow-proxy-common.conf` (XFF overwritten, `proxy_cache off`, `proxy_max_temp_file_size 0`, `proxy_hide_header` upstream cache hints) and `bluearrow-security-headers.conf` included per-location — location-level `add_header` suppresses inherited server-level headers in deployed nginx, so ALL security headers must come from the shared include. `Content-Security-Policy: default-src 'self'` + no-store. Snippet install paths are placeholders; adjust to real `/etc/nginx` layout at staging.

## Backups / restore drill
`pg_dump` private DB via env/pgpass/peer — NEVER a password on the command line; encrypt off-host (destination TBD, founder gate); key escrow separate; no plaintext copies. Proposed RPO ≤24h / RTO ≤4h pending approval. Restore drill template: provision a FRESH ISOLATED database (NEVER a production restore target), decrypt off-host, load dump, verify grants + `/ready` + one synthetic record. Erasure semantics: deleted accounts persist in backups until retention expiry — disclose.

## Current blockers / gates
- All live validation blocked: no SSH inventory, ports/perms/nginx unverified.
- Paths VERIFIED against real builds 2026-09-06: api tsc emits `dist/src/`, Next emits `.next/standalone`; both trees exist. Full Linux packaging + `nginx -t` still need the host (D1). Paths align with `api/package.json` (`tsc`→`dist/src`, `migrate`, `start: node dist/src/server.js`) and `next.config.ts` (`output:'standalone'`), but D1 must re-confirm against final builds.
- Env names aligned to backend contract: `APP_ORIGIN`, `SESSION_PEPPER`, `APP_MODE`, `OTP_DRIVER` (verified against `api/src/config.ts`). Web rewrite target via `API_INTERNAL_ORIGIN` (loopback only) per `next.config.ts`.
- Lockfile advisory review (R1) still pending; packaging hash records the pinned lockfile.

## Checks actually run (offline, this host = Windows/MINGW64, git-bash)
`bash -n` on all 3 scripts: pass. `fixture-tests.sh`: 16/16 pass. `inspect-only.sh`: correctly FAILS CLOSED here (systemctl/ss/nginx unavailable). Real packaging (`npm ci --omit=dev` on Linux) and `nginx -t`: NOT RUN (no Linux packaging host / no server). Fixture artifacts are explicitly marked non-deployable.
