#!/usr/bin/env bash
# Offline preflight — TWO separate checks, different guarantees:
#
#   preflight-offline.sh template-lint
#       Static lint of TEMPLATES in the repo. Placeholders (REPLACE-ME) are
#       EXPECTED here and are a PASS condition for templates.
#
#   preflight-offline.sh release-readiness <release-dir>
#       Concrete readiness gate for a packaged artifact. Placeholders, missing
#       entrypoints/dirs, forbidden files, fixture-only markers, manifest hash
#       mismatches and bad release ids are all FAILURES. This is the only
#       command allowed to support any "ready" claim, and even then only about
#       the artifact — never about a live host.
#
# No eval. No server access. Never prints file contents (no secret exposure).
set -uo pipefail

fail=0
ok()   { echo "ok: $*"; }
bad()  { echo "FAIL: $*"; fail=1; }

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OPS="$ROOT/ops/self-hosted"

cmd="${1:-}"
[ -n "$cmd" ] || { echo "usage: preflight-offline.sh template-lint | release-readiness <release-dir>"; exit 2; }

case "$cmd" in
template-lint)
  # Template files are SUPPOSED to carry REPLACE-ME placeholders.
  grep -rq 'REPLACE-ME' "$OPS/env" 2>/dev/null \
    && ok "templates keep REPLACE-ME placeholders (no real secrets committed)" \
    || bad "env templates lost their placeholders"
  # Backend contract (API-CONTRACT / api/src/config.ts): APP_ORIGIN + SESSION_PEPPER.
  grep -q 'APP_ORIGIN=' "$OPS/env/api.env.example" \
    && ok "api env uses backend contract name APP_ORIGIN" \
    || bad "api env missing APP_ORIGIN (backend contract)"
  grep -q 'SESSION_PEPPER=' "$OPS/env/api.env.example" \
    && ok "api env uses backend contract name SESSION_PEPPER" \
    || bad "api env missing SESSION_PEPPER (backend contract)"
  grep -q 'OTP_DRIVER=disabled' "$OPS/env/api.env.example" \
    && ok "production template ships OTP disabled" \
    || bad "api env template missing OTP_DRIVER=disabled"
  grep -q 'X-Forwarded-For \$remote_addr' "$OPS/nginx-proxy-common.conf" \
    && ok "XFF overwrite (not append)" || bad "XFF must be overwritten"
  grep -q 'location ^~ /api/v1/' "$OPS/nginx-bharathreports-snippet.conf" \
    && ok "API prefix uses ^~ (regex locations cannot override it)" \
    || bad "API location must use ^~ prefix"
  grep -q 'proxy_cache off;' "$OPS/nginx-proxy-common.conf" \
    && ok "proxy_cache off present" || bad "proxy_cache off missing"
  grep -q 'access_log off' "$OPS/nginx-bharathreports-snippet.conf" \
    && ok "access_log off present on API/private routes" \
    || bad "access_log off missing"
  grep -q 'access_log off' "$OPS/nginx-staging-localhost.conf" \
    && ok "staging listener also disables access logs" \
    || bad "staging listener missing access_log off"
  for m in ExecStartPre 'su -' --immutable; do
    if grep -rq --exclude=preflight-offline.sh -- "$m" "$OPS/systemd/" "$OPS/scripts/"; then
      bad "forbidden token present: $m"
    else ok "no '$m' in units/scripts"; fi
  done
  # self-check excluded; scan units/scripts (not this script) for live mutation
  if grep -rqE 'systemctl (restart|reload|stop)|nginx -T' --exclude=preflight-offline.sh "$OPS/scripts/"; then
    bad "script mutates/reloads live services"
  else ok "no live mutation in scripts"; fi
  grep -q 'CONTRACT-TO-VERIFY' "$OPS/systemd/bluearrow-api.service" \
    && ok "build-path contract still flagged for B1 confirmation" \
    || bad "CONTRACT-TO-VERIFY marker removed prematurely"
  grep -rq 'CONTRACT-TO-VERIFY' "$OPS/systemd/bluearrow-web.service" \
    && ok "web unit layout contract flagged for F1 confirmation" \
    || bad "web unit layout contract marker removed prematurely"
  if grep -rqn 'ExecStartPre' "$OPS/systemd/"; then bad "startup migrations present"; else ok "no startup migrations"; fi
  if grep -rqn --exclude=preflight-offline.sh -- 'su ' "$OPS/systemd/" "$OPS/scripts/"; then bad "su usage present"; else ok "no su usage"; fi
  if grep -rqn --exclude=preflight-offline.sh -- '--immutable' "$OPS/systemd/" "$OPS/scripts/"; then bad "bogus npm ci --immutable flag"; else ok "no npm ci --immutable flag"; fi
  if grep -rqnE 'nginx -T|systemctl (restart|reload|stop)' --exclude=preflight-offline.sh "$OPS/scripts/"; then bad "script mutates/reloads live services"; else ok "no live mutation in scripts"; fi
  ;;

release-readiness)
  RELDIR="${2:-}"
  [ -n "$RELDIR" ] || { echo "usage: preflight-offline.sh release-readiness <release-dir>"; exit 2; }
  [ -d "$RELDIR" ] || bad "release dir not found: $RELDIR"
  [ -d "$RELDIR" ] && case "$(cd "$RELDIR" && pwd)" in */.[!/]*) bad "refusing a hidden/incomplete dir";; esac
  rid="$(cat "$RELDIR/RELEASE_ID" 2>/dev/null || true)"
  case "$rid" in
    ''|.*|*/*|*[!A-Za-z0-9._-]*) bad "missing/invalid RELEASE_ID";;
    *) ok "release id '$rid' well-formed";;
  esac
  if [ -e "$RELDIR/FIXTURE-ONLY-NOT-DEPLOYABLE" ]; then
    bad "fixture-only artifact — must never reach a host"
  fi
  # Canonical layout + entrypoints.
  for p in web/server.js web/.next/static web/public api/dist/src/server.js api/dist/src/migrate.js \
           api/node_modules api/package.json api/package-lock.json api/migrations manifest.json; do
    [ -e "$RELDIR/$p" ] && ok "layout: $p" || bad "layout missing: $p"
  done
  # Unresolved placeholders / forbidden artifacts anywhere in the release.
  if grep -rq 'REPLACE-ME' "$RELDIR" 2>/dev/null; then
    bad "unresolved REPLACE-ME placeholder in release"
  else ok "no unresolved placeholders"; fi
  hits="$(find "$RELDIR" -type f \( -name '*.env' -o -name '.env*' -o -name '*.pem' -o -name '*.key' \
    -o -iname '*credential*' -o -iname '*id_rsa*' \) -print)"
  [ -z "$hits" ] && ok "no forbidden env/key files" || { bad "forbidden files present (names withheld)"; }
  # manifest hash verification (independent of packaging script).
  if node "$OPS/scripts/artifact-manifest.mjs" verify "$RELDIR"; then
    ok "complete JSON manifest and exact artifact file set verified"
  else bad "manifest rejected (not a host/provenance check)"; fi
  ;;

*)
  echo "unknown subcommand: $cmd"; exit 2;;
esac

[ "$fail" -eq 0 ] && { echo "preflight ($cmd): PASS"; exit 0; }
echo "preflight ($cmd): FAIL"; exit 1
