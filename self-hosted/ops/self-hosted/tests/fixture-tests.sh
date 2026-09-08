#!/usr/bin/env bash
# Synthetic offline tests only. Artifacts stay in OS temp; nothing is deleted.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
node --test "$HERE/artifacts.test.mjs"
