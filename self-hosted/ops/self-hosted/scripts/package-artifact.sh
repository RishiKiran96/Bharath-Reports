#!/usr/bin/env bash
# Package an immutable release tree for the canonical deployment layout:
#   <out>/<id>/web/server.js            (Next standalone server, .next/static and
#                                        public/ COPIED INSIDE the standalone root)
#   <out>/<id>/api/dist/src/server.js       (compiled Fastify API)
#   <out>/<id>/api/dist/src/migrate.js      (migration runner, operator-invoked only)
#   <out>/<id>/api/node_modules         (PRODUCTION deps only, installed on Linux)
#   <out>/<id>/api/package.json, api/package-lock.json, api/migrations/*.sql
#   <out>/<id>/manifest.json            (file sha256s, lockfile hash, revision)
# Never includes .env / keys / raw worker logs; staged filenames are scanned and
# packaging FAILS if env/key material is present.
#
# Usage:
#   package-artifact.sh <release-id> [dest-dir]
#   FIXTURE_TEST_ONLY=1 package-artifact.sh <release-id> [dest-dir]
#
# FIXTURE_TEST_ONLY=1 permits packaging on a non-Linux host with a PREBUILT
# fake node_modules for offline fixture tests ONLY. It is a test affordance:
# the resulting directory is named .fixture-<id> and must NEVER be deployed
# (release-readiness rejects it). There is no other bypass.
set -euo pipefail

REL="${1:?usage: package-artifact.sh <release-id> [dest-dir]}"
DEST="${2:-./releases}"
FIXTURE="${FIXTURE_TEST_ONLY:-0}"

fail() { echo "PACKAGE-FAIL: $*" >&2; exit 1; }

# Validate release id: no traversal, no leading dot, bounded charset/length.
case "$REL" in
  ''|.*|*/*|*[!A-Za-z0-9._-]*) fail "invalid release id '$REL' (allow [A-Za-z0-9._-], no leading dot, no slash)";;
esac
[ "${#REL}" -le 64 ] || fail "release id too long"

case "$FIXTURE" in
  0)
    [ "$(uname -s)" = "Linux" ] || fail "packaging must run on Linux (target CPU/Node). Refusing host '$(uname -s)'. Offline tests may use FIXTURE_TEST_ONLY=1."
    ;;
  1) echo "NOTE: fixture-test-only mode; output is NOT deployable." ;;
  *) fail "FIXTURE_TEST_ONLY must be 0 or 1" ;;
esac

# Source tree defaults to the repo root; SOURCE_DIR overrides it (used by
# offline fixture tests only — real packaging always uses the repo tree).
ROOT="${SOURCE_DIR:-$(cd "$(dirname "$0")/../../.." && pwd)}"
ROOT="$(cd "$ROOT" && pwd -P)"
if [ "$FIXTURE" = "0" ]; then
  [ -z "${SOURCE_DIR:-}" ] || fail "SOURCE_DIR is fixture-only"
  [ -z "$(git -C "$ROOT" status --porcelain)" ] || fail "real packaging requires a clean committed source tree"
fi
SRC_WEB="$ROOT"                 # Next app at tree root (next.config.ts output:'standalone')
SRC_API="$ROOT/api"
mkdir -p "$DEST"
DESTDIR="$(cd "$DEST" && pwd)"

OUT="$DESTDIR/$REL"
TMP="$DESTDIR/.incomplete-$REL"
[ -e "$OUT" ] && fail "destination $OUT already exists (refusing to merge/overwrite)"
if [ -e "$TMP" ]; then
  # A previous failed run left an incomplete artifact for inspection. Do NOT delete it.
  fail "incomplete temp artifact $TMP exists from a prior failure; inspect it, then choose a new release id"
fi

# Refuse recursive input/output nesting: destination may not sit inside any
# copied input, nor may an input sit inside the destination.
for inroot in "$SRC_API" "$SRC_WEB/.next" "$SRC_WEB/public"; do
  case "$DESTDIR/" in "$inroot"/*) fail "dest-dir inside copied input $inroot would recurse";; esac
  case "$inroot/" in "$DESTDIR"/*) fail "copied input $inroot inside dest-dir would recurse";; esac
done

# Required build inputs (B1/F1 contract).
NEED_WEB=".next/standalone/server.js|.next/static|public"
NEED_API="dist/src/server.js|dist/src/migrate.js|package.json|package-lock.json|migrations"
missing=""
for p in ${NEED_WEB//|/ }; do [ -e "$SRC_WEB/$p" ] || missing="$missing web:$p"; done
for p in ${NEED_API//|/ }; do [ -e "$SRC_API/$p" ] || missing="$missing api:$p"; done
[ -z "$missing" ] || fail "missing build outputs:$missing (build B1/F1 first)"

mkdir -p "$TMP/web" "$TMP/api"

# --- web: standalone output is the serving root; static+public must live INSIDE it.
cp -r "$SRC_WEB/.next/standalone/." "$TMP/web/"
mkdir -p "$TMP/web/.next"
cp -r "$SRC_WEB/.next/static" "$TMP/web/.next/static"
cp -r "$SRC_WEB/public" "$TMP/web/public"

# --- api: compiled dist, migrations, package manifests.
cp -r "$SRC_API/dist" "$TMP/api/dist"
cp -r "$SRC_API/migrations" "$TMP/api/migrations"
cp "$SRC_API/package.json" "$SRC_API/package-lock.json" "$TMP/api/"

# Include the component license map and texts in distributable release artifacts.
cp "$SRC_WEB/LICENSE" "$SRC_WEB/LICENSING.md" "$SRC_WEB/THIRD_PARTY_NOTICES.md" "$TMP/"
cp -r "$SRC_WEB/LICENSES" "$TMP/LICENSES"
cp "$SRC_API/LICENSE" "$SRC_API/LICENSING.md" "$TMP/api/"

# --- api node_modules: production dependencies installed on the packaging host.
if [ "$FIXTURE" = "1" ]; then
  [ -d "$SRC_API/node_modules" ] || fail "fixture mode needs a prebuilt $SRC_API/node_modules (fake tree for tests only)"
  cp -r "$SRC_API/node_modules" "$TMP/api/node_modules"
else
  npm ci --omit=dev --ignore-scripts --bin-links=false --prefix "$TMP/api" >/dev/null 2>&1 || fail "isolated production dependency install failed"
  # Never prune/reinstall dependencies in the source workspace.
fi

# --- secret scan of staged FILE NAMES before declaring success.
hits="$(find "$TMP" -type f \( -name '*.env' -o -name '.env*' -o -name '*.pem' -o -name '*.key' \
  -o -iname '*secret*' -o -iname '*credential*' -o -iname '*id_rsa*' -o -iname '*password*' \) -print || true)"
[ -z "$hits" ] || fail "forbidden env/key-named files staged:\n$hits"
# .next/standalone can embed build-time env; refuse anything named like env dumps.
if find "$TMP/web" -type f -name '.env.production*' | grep -q .; then fail ".env.production artifacts staged"; fi

# --- manifest: file hashes, pinned lockfile hash, revision metadata.
REVISION="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
echo "$REL" > "$TMP/RELEASE_ID"
[ "$FIXTURE" = 1 ] && echo "fixture-only; never deploy" > "$TMP/FIXTURE-ONLY-NOT-DEPLOYABLE"
node "$(dirname "$0")/artifact-manifest.mjs" create "$TMP" "$REVISION" "$FIXTURE" || fail "manifest generation rejected staged artifact"

# Atomically promote the complete artifact. On any failure above, $TMP remains
# as .incomplete-$REL for inspection (no deletes anywhere in this script).
mv "$TMP" "$OUT"
echo "Staged $OUT"
echo "Canonical layout: web/server.js web/.next/static web/public api/dist/src/server.js api/dist/src/migrate.js api/node_modules api/package.json api/migrations"
