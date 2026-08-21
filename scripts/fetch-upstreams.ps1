<#
.SYNOPSIS
  Reproducible acquisition of the pinned upstream source donors for
  Bharath Reports (Project Blue Arrow). Idempotent: re-running verifies
  an existing clone instead of recreating it.

.DESCRIPTION
  Clones four pinned open-source repositories into the gitignored
  `.upstream/` directory using blobless, sparse, no-checkout clones and
  detaches each at the exact commit recorded in
  docs/plan/UPSTREAM-REUSE-PLAN.md. The script refuses to clone over a
  non-matching existing directory, verifies every pin, and verifies that
  each repository's license file exists and matches the recorded license.

  The upstream trees are study/donation sources only. They are never
  committed to Git and never deployed.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

function Fail {
  param([string]$Message)
  Write-Host "FAIL: $Message" -ForegroundColor Red
  exit 1
}

# ---------------------------------------------------------------------------
# Resolve the repository root explicitly (must run inside the repo).
# ---------------------------------------------------------------------------
$root = (git rev-parse --show-toplevel 2>$null)
if ($LASTEXITCODE -ne 0 -or -not $root) {
  Fail 'could not resolve the repository root; run this script from inside the repository.'
}
$root = (Resolve-Path $root).Path
$upstreamDir = Join-Path $root '.upstream'
Write-Host "Repository root: $root"
Write-Host "Upstream directory: $upstreamDir"

# ---------------------------------------------------------------------------
# The accepted donor set. Any change here is an upgrade and requires a new
# review, dependency diff, license check, provenance update and regression
# run (see docs/plan/UPSTREAM-REUSE-PLAN.md).
# ---------------------------------------------------------------------------
$targets = @(
  @{
    Name       = 'medikeep'
    Url        = 'https://github.com/afairgiant/MediKeep.git'
    Pin        = '0638d50ed718f602782b8b8c9ebc605f49450118'
    License    = 'Apache-2.0'
    LicenseHint = 'Apache License'
    Paths      = @(
      'LICENSE', 'README.md', 'docs/developer-guide', 'docs/wiki',
      'frontend/package.json', 'frontend/src/components',
      'frontend/src/constants', 'frontend/src/hooks', 'frontend/src/i18n',
      'frontend/src/pages', 'frontend/src/services', 'frontend/src/utils',
      'frontend/public/locales/en', 'shared/data'
    )
  },
  @{
    Name       = 'healthsamurai-phr'
    Url        = 'https://github.com/HealthSamurai/phr.git'
    Pin        = 'b2f88ca31698f42f02af333175796ee13fb32e05'
    License    = 'MIT'
    LicenseHint = 'MIT License'
    Paths      = @(
      'LICENSE', 'README.md', 'package.json', 'src/components',
      'src/routes', 'src/lib', 'src/fhir-types/README.md',
      'fhir/definitions/questionnaires', 'server/routes/patients.ts',
      'server/routes/health-record.ts', 'server/routes/summary.ts',
      'server/routes/questionnaire.ts', 'scripts/seed-demo-data.ts'
    )
  },
  @{
    Name       = 'medplum'
    Url        = 'https://github.com/medplum/medplum.git'
    Pin        = 'b29db2f4d8db88d6d1fb0678ef86a881d0fd1fb7'
    License    = 'Apache-2.0'
    LicenseHint = 'Apache License'
    Paths      = @(
      'LICENSE.txt', 'NOTICE.txt', 'packages/fhirtypes',
      'packages/core', 'packages/react/src/DiagnosticReportDisplay',
      'examples/medplum-smart-on-fhir-demo'
    )
  },
  @{
    Name       = 'abdm-fhir-examples'
    Url        = 'https://github.com/Nirmitee-tech/abdm-fhir-bundle-examples.git'
    Pin        = '3bb42ccfe185db597361cdc8e1d5e7ad9b8c445e'
    License    = 'MIT'
    LicenseHint = 'MIT'
    Paths      = @('LICENSE', 'README.md', 'examples', 'bundles', 'src', 'notes')
  }
)

function Test-License {
  param([string]$Dir, [string]$Name, [string]$Hint, [string[]]$Candidates)
  foreach ($file in $Candidates) {
    $path = Join-Path $Dir $file
    if (Test-Path -Path $path -PathType Leaf) {
      $content = Get-Content -Path $path -Raw -ErrorAction SilentlyContinue
      if ($content -match [regex]::Escape($Hint)) {
        return $true
      }
    }
  }
  return $false
}

function Verify-Clone {
  param([hashtable]$Target)
  $dir = Join-Path $upstreamDir $Target.Name

  $head = (git -C $dir rev-parse HEAD 2>$null)
  if ($LASTEXITCODE -ne 0) {
    Fail "$($Target.Name): existing directory is not a Git repository. Remove it and re-run."
  }
  if ($head -ne $Target.Pin) {
    Fail "$($Target.Name): existing clone is at $head, expected pin $($Target.Pin). Remove it and re-run."
  }

  $licenseCandidates = @('LICENSE', 'LICENSE.txt', 'LICENSE.md')
  if (-not (Test-License $dir $Target.Name $Target.LicenseHint $licenseCandidates)) {
    Fail "$($Target.Name): license file missing or does not match recorded license ($($Target.License))."
  }
  Write-Host "OK   $($Target.Name) @ $($Target.Pin) ($($Target.License))" -ForegroundColor Green
}

function Ensure-Clone {
  param([hashtable]$Target)
  $dir = Join-Path $upstreamDir $Target.Name
  $paths = $Target.Paths -join ' '

  if (Test-Path -Path $dir) {
    Verify-Clone $Target
    return
  }

  Write-Host "Cloning $($Target.Name) @ $($Target.Pin) ..." -ForegroundColor Cyan
  New-Item -ItemType Directory -Path $upstreamDir -Force | Out-Null
  git clone --filter=blob:none --sparse --no-checkout $Target.Url $dir | Out-Host
  if ($LASTEXITCODE -ne 0) { Fail "$($Target.Name): clone failed." }

  # Sparse patterns are recorded at HEAD; --skip-checks tolerates paths that
  # exist at the pin but not at the repository's current default tip.
  git -C $dir sparse-checkout set --skip-checks @($Target.Paths) | Out-Host
  if ($LASTEXITCODE -ne 0) { Fail "$($Target.Name): sparse-checkout configuration failed." }

  git -C $dir fetch --depth 1 origin $Target.Pin | Out-Host
  if ($LASTEXITCODE -ne 0) { Fail "$($Target.Name): could not fetch pinned commit $($Target.Pin)." }

  git -C $dir checkout --detach --force $Target.Pin | Out-Host
  if ($LASTEXITCODE -ne 0) { Fail "$($Target.Name): could not check out pinned commit." }

  # Cone-mode sparse checkout materialises sibling files of included paths
  # (e.g. .env templates). The acquisition procedure forbids .env*, credentials,
  # and key material in the study trees, so strip them deterministically.
  Get-ChildItem -Path $dir -Recurse -Force -ErrorAction SilentlyContinue |
    Where-Object {
      -not $_.FullName.Contains('\\.git') -and -not $_.PSIsContainer -and
      ($_.Name -like '.env*' -or $_.Name -match '(?i)(credentials|\.key$|\.pem$|\.p12$)')
    } |
    Remove-Item -Force -ErrorAction SilentlyContinue

  Verify-Clone $Target
}

foreach ($target in $targets) {
  Ensure-Clone $target
}

# Step 8 of the acquisition procedure: upstream clones must never carry
# secrets, generated data, uploads, screenshots, or nested .git data into the
# application source. The sparse sets already exclude those paths; assert the
# obvious exclusions anyway so a future pin/path edit fails loudly.
Write-Host 'Scanning acquired trees for excluded artifacts ...'
$excluded = Get-ChildItem -Path $upstreamDir -Recurse -Force -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -like '.env*' -or $_.Name -match '(?i)(credentials|\.key$|\.pem$)' }
if ($excluded) {
  $names = ($excluded | Select-Object -ExpandProperty FullName) -join "`n  "
  Fail "acquired trees contain excluded artifacts:`n  $names"
}
Write-Host 'No excluded artifacts found.' -ForegroundColor Green

Write-Host ''
Write-Host 'UP0 acquisition complete: all pins and licenses verified.' -ForegroundColor Green
Write-Host 'Adaptation tracking lives in docs/provenance/UPSTREAM-SOURCES.md and' -ForegroundColor Green
Write-Host 'docs/provenance/ADAPTATION-LOG.md; notices in THIRD_PARTY_NOTICES.md.' -ForegroundColor Green
