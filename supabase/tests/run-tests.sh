#!/usr/bin/env bash
# =============================================================================
# Deterministic LOCAL-only pgTAP runner for DB1.
#
# It refuses a linked project ref before starting anything, then starts the
# local Docker stack, resets only the local database, and runs every SQL file
# under supabase/tests/database/. It never runs db push or contacts production.
# =============================================================================

set -euo pipefail
cd "$(dirname "$0")/../.."

if [[ -f supabase/.temp/project-ref ]]; then
  echo "ERROR: this worktree is linked to a Supabase project; refusing local test run." >&2
  echo "Remove the local link first (supabase unlink) and retry." >&2
  exit 2
fi

if ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker Desktop is not running. Start it before running local DB tests." >&2
  exit 1
fi

if command -v supabase >/dev/null 2>&1; then
  supabase_cmd=(supabase)
elif command -v npx >/dev/null 2>&1; then
  # Pin the tested wrapper version; it still targets only --local.
  supabase_cmd=(npx --yes supabase@2.115.0)
else
  echo "ERROR: Supabase CLI not found. Install it or make npx available." >&2
  exit 1
fi

echo ">> Starting local Supabase containers..."
# Newer CLI versions print local demo keys on stdout; suppress them even though
# they are non-production defaults so test logs never normalize key exposure.
if ! "${supabase_cmd[@]}" start >/dev/null; then
  echo ">> Local stack health was still settling; retrying start once..." >&2
  sleep 15
  "${supabase_cmd[@]}" start >/dev/null
fi
# Give dependent local services a brief settle window before the destructive
# reset; this avoids a known startup/reset race on Docker Desktop.
sleep 3

echo ">> Resetting local database (migrations + synthetic seed only)..."
if ! "${supabase_cmd[@]}" db reset --local; then
  echo ">> Local service health check raced the reset; retrying once..." >&2
  sleep 20
  "${supabase_cmd[@]}" db reset --local
fi

echo ">> Running pgTAP tests in supabase/tests/database/..."
"${supabase_cmd[@]}" test db --local

echo ">> Running local PostgREST/JWT integration probes..."
node supabase/tests/http-claims.test.mjs

echo ">> OK — DB1 local RLS + PostgREST suite passed."
