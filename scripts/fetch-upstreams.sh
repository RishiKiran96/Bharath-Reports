#!/usr/bin/env bash
# Reproducible acquisition of the pinned upstream source donors for
# Bharath Reports (Project Blue Arrow). Idempotent: re-running verifies an
# existing clone instead of recreating it.
#
# Clones four pinned open-source repositories into the gitignored `.upstream/`
# directory using blobless, sparse, no-checkout clones and detaches each at
# the exact commit recorded in docs/plan/UPSTREAM-REUSE-PLAN.md. The script
# refuses to clone over a non-matching existing directory, verifies every pin,
# and verifies that each repository's license file matches the recorded
# license. Upstream trees are study/donation sources only: they are never
# committed to Git and never deployed.
set -euo pipefail

fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

# Resolve the repository root explicitly.
root="$(git rev-parse --show-toplevel 2>/dev/null)" \
  || fail 'could not resolve the repository root; run this script from inside the repository.'
upstream_dir="$root/.upstream"
echo "Repository root: $root"
echo "Upstream directory: $upstream_dir"

# The accepted donor set. Any change here is an upgrade and requires a new
# review, dependency diff, license check, provenance update and regression run.
targets=(
  "medikeep|https://github.com/afairgiant/MediKeep.git|0638d50ed718f602782b8b8c9ebc605f49450118|Apache-2.0|Apache License|LICENSE README.md docs/developer-guide docs/wiki frontend/package.json frontend/src/components frontend/src/constants frontend/src/hooks frontend/src/i18n frontend/src/pages frontend/src/services frontend/src/utils frontend/public/locales/en shared/data"
  "healthsamurai-phr|https://github.com/HealthSamurai/phr.git|b2f88ca31698f42f02af333175796ee13fb32e05|MIT|MIT License|LICENSE README.md package.json src/components src/routes src/lib src/fhir-types/README.md fhir/definitions/questionnaires server/routes/patients.ts server/routes/health-record.ts server/routes/summary.ts server/routes/questionnaire.ts scripts/seed-demo-data.ts"
  "medplum|https://github.com/medplum/medplum.git|b29db2f4d8db88d6d1fb0678ef86a881d0fd1fb7|Apache-2.0|Apache License|LICENSE.txt NOTICE.txt packages/fhirtypes packages/core packages/react/src/DiagnosticReportDisplay examples/medplum-smart-on-fhir-demo"
  "abdm-fhir-examples|https://github.com/Nirmitee-tech/abdm-fhir-bundle-examples.git|3bb42ccfe185db597361cdc8e1d5e7ad9b8c445e|MIT|MIT|LICENSE README.md examples bundles src notes"
)

verify_clone() {
  local name="$1" pin="$2" license="$3" hint="$4"
  local dir="$upstream_dir/$name"
  local head
  head="$(git -C "$dir" rev-parse HEAD 2>/dev/null)" \
    || fail "$name: existing directory is not a Git repository. Remove it and re-run."
  [ "$head" = "$pin" ] \
    || fail "$name: existing clone is at $head, expected pin $pin. Remove it and re-run."

  local found=0 f
  for f in LICENSE LICENSE.txt LICENSE.md; do
    if [ -f "$dir/$f" ] && grep -qiE "$hint" "$dir/$f"; then found=1; break; fi
  done
  [ "$found" = "1" ] \
    || fail "$name: license file missing or does not match recorded license ($license)."
  printf 'OK   %s @ %s (%s)\n' "$name" "$pin" "$license"
}

ensure_clone() {
  local name url pin license hint paths
  IFS='|' read -r name url pin license hint paths <<<"$1"
  local dir="$upstream_dir/$name"

  if [ -d "$dir" ]; then
    verify_clone "$name" "$pin" "$license" "$hint"
    return
  fi

  echo "Cloning $name @ $pin ..."
  mkdir -p "$upstream_dir"
  git clone --filter=blob:none --sparse --no-checkout "$url" "$dir" \
    || fail "$name: clone failed."

  # Sparse patterns are recorded at HEAD; --skip-checks tolerates paths that
  # exist at the pin but not at the repository's current default tip.
  # shellcheck disable=SC2086
  git -C "$dir" sparse-checkout set --skip-checks $paths \
    || fail "$name: sparse-checkout configuration failed."

  git -C "$dir" fetch --depth 1 origin "$pin" \
    || fail "$name: could not fetch pinned commit $pin."

  git -C "$dir" checkout --detach --force "$pin" \
    || fail "$name: could not check out pinned commit."

  # Cone-mode sparse checkout materialises sibling files of included paths
  # (e.g. .env templates). The acquisition procedure forbids .env*, credentials,
  # and key material in the study trees, so strip them deterministically.
  find "$dir" \( -name '.env*' -o -iname '*credentials*' -o -name '*.key' -o -name '*.pem' -o -name '*.p12' \) \
    -not -path '*/.git/*' -type f -delete 2>/dev/null || true

  verify_clone "$name" "$pin" "$license" "$hint"
}

for t in "${targets[@]}"; do
  ensure_clone "$t"
done

# Step 8 of the acquisition procedure: upstream clones must never carry
# secrets, generated data, uploads, screenshots, or nested .git data into the
# application source. The sparse sets already exclude those paths; assert the
# obvious exclusions anyway so a future pin/path edit fails loudly.
echo 'Scanning acquired trees for excluded artifacts ...'
excluded="$(find "$upstream_dir" \( -name '.env*' -o -iname '*credentials*' -o -name '*.key' -o -name '*.pem' \) -not -path '*/\.git/*' 2>/dev/null || true)"
if [ -n "$excluded" ]; then
  fail "acquired trees contain excluded artifacts:\n  $excluded"
fi
echo 'No excluded artifacts found.'

echo
echo 'UP0 acquisition complete: all pins and licenses verified.'
echo 'Adaptation tracking lives in docs/provenance/UPSTREAM-SOURCES.md and'
echo 'docs/provenance/ADAPTATION-LOG.md; notices in THIRD_PARTY_NOTICES.md.'
