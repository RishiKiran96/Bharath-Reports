# Upstream sources registry (UP0)

> **Status:** Active. Regenerated/verified by `scripts/fetch-upstreams.ps1` (Windows)
> and `scripts/fetch-upstreams.sh` (POSIX). Reproduce with one command; verify pins
> and licenses automatically.
> **Authority:** `docs/plan/UPSTREAM-REUSE-PLAN.md` (binding decision 2026-08-21).

The upstream repositories below are **source donors**, not runtimes. They are
cloned under the gitignored `.upstream/` directory as blobless, sparse,
no-checkout working copies detached at the exact pinned commits. They are never
committed to Git, never deployed, and never run in production.

Any change to a pin or a sparse path is an **upgrade** and requires a new
review, dependency diff, license check, provenance update, and regression run.

## Acquisition procedure

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/fetch-upstreams.ps1
```

```bash
# POSIX
bash scripts/fetch-upstreams.sh
```

The script is idempotent (re-runs verify an existing clone), refuses to clone
over a non-matching directory, clones with `--filter=blob:none --sparse
--no-checkout`, fetches and detaches at the exact pin, applies the sparse paths,
strips `.env*`/credential/key artifacts, and then verifies:

1. `git rev-parse HEAD` equals the pin;
2. the repository's license file exists and matches the recorded license;
3. no excluded artifacts (`.env*`, credentials, key material) remain.

## Acquired sources

| Local clone | Repository | Pin | License | Acquisition date | Role |
|---|---|---|---|---|---|
| `.upstream/medikeep` | [afairgiant/MediKeep](https://github.com/afairgiant/MediKeep) | `0638d50ed718f602782b8b8c9ebc605f49450118` | Apache-2.0 | 2026-08-21 | Primary PHR UI, forms, reports, export, responsive patterns, pure utilities, test patterns |
| `.upstream/healthsamurai-phr` | [HealthSamurai/phr](https://github.com/HealthSamurai/phr) | `b2f88ca31698f42f02af333175796ee13fb32e05` | MIT | 2026-08-21 | Family/patient chart, generic health CRUD, patient summary, questionnaire and FHIR mapping reference |
| `.upstream/medplum` | [medplum/medplum](https://github.com/medplum/medplum) | `b29db2f4d8db88d6d1fb0678ef86a881d0fd1fb7` | Apache-2.0 | 2026-08-21 | Maintained FHIR R4 TypeScript types and selected pure utilities; React display reference |
| `.upstream/abdm-fhir-examples` | [Nirmitee-tech/abdm-fhir-bundle-examples](https://github.com/Nirmitee-tech/abdm-fhir-bundle-examples) | `3bb42ccfe185db597361cdc8e1d5e7ad9b8c445e` | MIT | 2026-08-21 | Deferred synthetic ABDM/FHIR bundle fixtures only |

## Selected sparse paths

### MediKeep (`.upstream/medikeep`)

`LICENSE`, `README.md`, `docs/developer-guide`, `docs/wiki`,
`frontend/package.json`, `frontend/src/components`, `frontend/src/constants`,
`frontend/src/hooks`, `frontend/src/i18n`, `frontend/src/pages`,
`frontend/src/services`, `frontend/src/utils`, `frontend/public/locales/en`,
`shared/data`

### Health Samurai PHR (`.upstream/healthsamurai-phr`)

`LICENSE`, `README.md`, `package.json`, `src/components`, `src/routes`,
`src/lib`, `src/fhir-types/README.md`, `fhir/definitions/questionnaires`,
`server/routes/patients.ts`, `server/routes/health-record.ts`,
`server/routes/summary.ts`, `server/routes/questionnaire.ts`,
`scripts/seed-demo-data.ts`

### Medplum (`.upstream/medplum`)

`LICENSE.txt`, `NOTICE.txt`, `packages/fhirtypes`, `packages/core`,
`packages/react/src/DiagnosticReportDisplay`,
`examples/medplum-smart-on-fhir-demo`

### ABDM FHIR examples (`.upstream/abdm-fhir-examples`)

Entire repository (small; future synthetic fixtures only).

## Reuse classes

| Class | Meaning | Required handling |
|---|---|---|
| `COPY` | Code fits with only import, type, naming, styling, or formatting edits | Preserve structure and tests; record provenance and all modifications |
| `ADAPT` | Product logic or component is useful, but routing, data access, model, i18n, or security must change | Retain useful implementation; replace forbidden boundaries; add Blue Arrow tests |
| `PACKAGE` | Use the published, pinned dependency rather than copying its source | Pin exact version in `package-lock.json`; retain license notice; test bundle/client behavior |
| `REFERENCE` | Study behavior or field choices, but write Blue Arrow-specific code | Do not copy source; record the design influence only if material |
| `EXCLUDE` | Out of scope, unsafe, incompatible, or license-inappropriate | Must not enter product code or deployed dependencies |

The default is `ADAPT`, not blind copy. Every donor path must be classified
before it enters the app; per-file records live in
[`ADAPTATION-LOG.md`](ADAPTATION-LOG.md).
