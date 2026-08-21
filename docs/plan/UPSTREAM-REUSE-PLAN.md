# Bharath Reports V1 — upstream clone and reuse execution plan

> **Status:** Accepted and binding next product move
> **Decision date:** 2026-08-21
> **Immediate next task:** `UP0` in `docs/plan/TASKS.md`
> **Architecture authority:** `docs/architecture/ADR-002-vercel-supabase.md`
> **Security authority:** `docs/security/THREAT-MODEL.md` and `docs/production/LAUNCH-GATES.md`

## 1. Objective

Finish the Bharath Reports V1 by reusing proven open-source PHR code wherever it fits, while preserving the security foundation already implemented in this repository.

This is **not** a plan to replace Bharath Reports with an EHR fork. Bharath Reports remains a patient-controlled family PHR built on Next.js, browser-only Supabase access, Supabase Auth, PostgreSQL RLS, and the existing `person`/`family` model. The upstream projects are source donors for UI, domain forms, FHIR mapping, utilities, fixtures, and tests.

The execution rule is:

```text
keep Blue Arrow's trust boundary and database
    + adapt MediKeep's PHR product code
    + adapt Health Samurai's family/FHIR PHR code
    + consume selected Medplum libraries
    + retain ABDM examples as deferred interoperability fixtures
```

An implementation agent must not broaden V1. Images/PDFs, OCR, AI, ABHA connectivity, doctor accounts, public links, appointments, payments, medical recommendations, and open registration remain out of scope.

## 2. Non-negotiable decisions

1. Do not replace the existing Supabase migrations, functions, triggers, RLS policies, grants, or tests with an upstream backend.
2. Do not run FastAPI, Bun, Aidbox, Redis, a Medplum server, SQLite, or an additional application database in production V1.
3. Do not copy upstream authentication, sessions, authorization middleware, access policies, invitations, deletion workers, audit payloads, or storage services.
4. Medical reads and writes happen only from client-side code in the user's browser to Supabase with the publishable key and user JWT. No medical payload enters a Vercel route handler, Server Action, middleware, SSR/RSC fetch, log, analytics call, or cache.
5. Existing Blue Arrow table names and authority rules are canonical. Upstream models are mapped to them; Blue Arrow is not reshaped merely to match a donor.
6. Preserve the current landing page and brand. Reused UI must be restyled to the Bharath Reports plum/mauve system and must not retain donor logos, trademarks, screenshots, product names, or visual identity.
7. Every copied or substantially adapted file must have traceable provenance and retain required notices.
8. A copied component is not accepted until its upstream network calls, storage assumptions, analytics, and logging have been removed or replaced.
9. Synthetic data only until the existing launch gates permit real health data.

## 3. Upstreams to acquire

Create reproducible, shallow, pinned working copies under a gitignored `.upstream/` directory. Do not add them as Git submodules and do not deploy `.upstream/`.

| Local clone | Repository | Pin | License | Role |
|---|---|---|---|---|
| `.upstream/medikeep` | [afairgiant/MediKeep](https://github.com/afairgiant/MediKeep) | `0638d50ed718f602782b8b8c9ebc605f49450118` | Apache-2.0 | Primary PHR UI, forms, reports, export, responsive patterns, pure utilities, test patterns |
| `.upstream/healthsamurai-phr` | [HealthSamurai/phr](https://github.com/HealthSamurai/phr) | `b2f88ca31698f42f02af333175796ee13fb32e05` | MIT | Family/patient chart, generic health CRUD, patient summary, questionnaire and FHIR mapping reference |
| `.upstream/medplum` | [medplum/medplum](https://github.com/medplum/medplum) | `b29db2f4d8db88d6d1fb0678ef86a881d0fd1fb7` / packages `5.1.31` | Apache-2.0 | Maintained FHIR R4 TypeScript types and selected pure utilities; React display reference |
| `.upstream/abdm-fhir-examples` | [Nirmitee-tech/abdm-fhir-bundle-examples](https://github.com/Nirmitee-tech/abdm-fhir-bundle-examples) | `3bb42ccfe185db597361cdc8e1d5e7ad9b8c445e` | MIT | Deferred synthetic ABDM/FHIR bundle fixtures only |

The pins are evidence, not an instruction to follow each upstream's latest branch. An upgrade is a separate task requiring a new review, dependency diff, license check, provenance update, and regression run.

### 3.1 Reproducible acquisition procedure

`UP0` must add an idempotent `scripts/fetch-upstreams.ps1` and, if the active development environment requires it, a matching POSIX script. The script must:

1. Resolve the repository root explicitly.
2. Refuse to clone over a non-matching existing directory.
3. Clone with `--filter=blob:none --sparse --no-checkout`.
4. Fetch and detach at the exact commit above.
5. Configure sparse checkout to the paths listed below.
6. Verify `git rev-parse HEAD` equals the pin.
7. Verify each upstream license file exists and matches the recorded license.
8. Never copy `.env*`, credentials, generated databases, uploads, screenshots, donor branding, or nested `.git` data into application source.

Sparse paths:

- MediKeep: `LICENSE`, `README.md`, `docs/developer-guide`, `docs/wiki`, `frontend/package.json`, `frontend/src/components`, `frontend/src/constants`, `frontend/src/hooks`, `frontend/src/i18n`, `frontend/src/pages`, `frontend/src/services`, `frontend/src/utils`, `frontend/public/locales/en`, `shared/data`, and the relevant frontend tests.
- Health Samurai PHR: `LICENSE`, `README.md`, `package.json`, `src/components`, `src/routes`, `src/lib`, `src/fhir-types/README.md`, `fhir/definitions/questionnaires`, `server/routes/patients.ts`, `server/routes/health-record.ts`, `server/routes/summary.ts`, `server/routes/questionnaire.ts`, and `scripts/seed-demo-data.ts`.
- Medplum: `LICENSE.txt`, `NOTICE.txt` if present, `packages/fhirtypes`, `packages/core`, `packages/react/src/DiagnosticReportDisplay`, and `examples/medplum-smart-on-fhir-demo`.
- ABDM examples: entire repository; it is small and used only for future synthetic fixtures.

### 3.2 Provenance artifacts

`UP0` must also create and maintain:

- `THIRD_PARTY_NOTICES.md` — license and attribution notices shipped with Bharath Reports.
- `docs/provenance/UPSTREAM-SOURCES.md` — repository URL, pin, license, acquisition date, selected paths, and reason for use.
- `docs/provenance/ADAPTATION-LOG.md` — one row per copied/adapted Bharath Reports file: local path, upstream repository/path/pin, reuse class, material modifications, and reviewer.

For every substantial source copy, add a short source comment where the language supports comments. Example:

```text
Adapted from afairgiant/MediKeep@0638d50, frontend/src/…
Licensed under Apache-2.0; modified for Bharath Reports.
```

Do not add source comments to JSON translations or generated artifacts when comments would invalidate the file; the adaptation log covers those files.

## 4. Reuse classes

Every donor path must be classified before it enters the app:

| Class | Meaning | Required handling |
|---|---|---|
| `COPY` | Code fits with only import, type, naming, styling, or formatting edits | Preserve structure and tests; record provenance and all modifications |
| `ADAPT` | Product logic or component is useful, but routing, data access, model, i18n, or security must change | Retain useful implementation; replace forbidden boundaries; add Blue Arrow tests |
| `PACKAGE` | Use the published, pinned dependency rather than copying its source | Pin exact version in `package-lock.json`; retain license notice; test bundle/client behavior |
| `REFERENCE` | Study behavior or field choices, but write Blue Arrow-specific code | Do not copy source; record the design influence only if material |
| `EXCLUDE` | Out of scope, unsafe, incompatible, or license-inappropriate | Must not enter product code or deployed dependencies |

The default is `ADAPT`, not blind copy.

## 5. Accepted Bharath Reports application structure

The authenticated app is a client-rendered Next.js route group. The implementation may refine filenames, but it must preserve these boundaries:

```text
app/
  (public)/                         public/static marketing only
  (auth)/login/                    phone/OTP and invite entry
  (app)/                           authenticated client shell; no server medical fetches
    layout.tsx
    dashboard/page.tsx
    people/new/page.tsx
    people/[personId]/page.tsx
    people/[personId]/reports/new/page.tsx
    people/[personId]/reports/[reportId]/page.tsx
    people/[personId]/summary/page.tsx
    search/page.tsx
    export/page.tsx
    settings/page.tsx
components/
  app-shell/
  family/
  health/
  reports/
  forms/
  ui/
lib/
  supabase/browser.ts               browser client only
  data/                             typed browser repositories/RPC wrappers
  domain/                           Blue Arrow types and pure transformations
  fhir/                             export/import boundary, never the auth boundary
  i18n/
tests/
  architecture/
  components/
  e2e/
  fixtures/
```

Every file below `app/(app)` that reads medical data must be a client component, or must render a static client component without accepting or fetching medical props. `ARCH1` must enforce this.

## 6. Dependency policy

The reuse strategy intentionally aligns on Mantine because MediKeep uses Mantine 8.3.18 and Medplum 5.1.31's React package targets the same version.

`UP1` should add only dependencies justified by an accepted slice:

- `@supabase/supabase-js` — browser Auth/Data API client.
- `@mantine/core@8.3.18`, `@mantine/hooks@8.3.18`, `@mantine/form@8.3.18`, `@mantine/notifications@8.3.18` — authenticated product UI and closest reuse path.
- `@tabler/icons-react` — donor-compatible icons; only imported icons should bundle.
- `i18next` and `react-i18next` — product and legally material EN/TE/KN text.
- `@medplum/fhirtypes@5.1.31` — FHIR R4 types at the interoperability boundary.
- `@medplum/core@5.1.31` only if `FHIR1` proves a named utility is needed and client-safe.
- Vitest, Testing Library, user-event, and jsdom for ported component tests.

Do not add `@medplum/react` wholesale in V1. It duplicates UI concerns and brings optional peer surfaces not needed for the frozen scope. Do not add Axios when Supabase and `fetch` are sufficient. Do not add React Router; Next App Router replaces it. Do not add Chart.js/Recharts until an accepted V1 screen requires a chart; V1 requires report values and timeline, not clinical trend interpretation.

`UP1` must prove a clean Next build, client-only Mantine provider, no hydration warning, no medical server fetch, acceptable bundle change, and correct brand tokens before product components are ported.

## 7. Feature-by-feature source map

### 7.1 Authenticated application shell and responsive navigation

**Bharath Reports targets**

- `app/(app)/layout.tsx`
- `components/app-shell/AppShell.tsx`
- `components/app-shell/DesktopSidebar.tsx`
- `components/app-shell/MobileNavigation.tsx`
- `components/app-shell/PageHeader.tsx`
- `components/ui/EmptyState.tsx`
- `components/ui/LoadingState.tsx`

**Primary donor paths**

- MediKeep `frontend/src/components/navigation/ResponsiveNavigation.jsx`
- MediKeep `frontend/src/components/navigation/DesktopSidebar.jsx`
- MediKeep `frontend/src/components/navigation/MobileDrawer.jsx`
- MediKeep `frontend/src/components/navigation/MobileNavigation.jsx`
- MediKeep `frontend/src/components/layout/PageHeader.jsx`
- MediKeep `frontend/src/components/layouts/ResponsiveLayout.jsx`
- MediKeep `frontend/src/components/shared/EmptyState.jsx`
- MediKeep `frontend/src/components/shared/MedicalPageLoading.jsx`
- Health Samurai `src/components/app-layout.tsx` and `src/components/app-sidebar.tsx`

**Method:** `ADAPT`. Prefer MediKeep's breakpoint/navigation behavior and Mantine integration. Use Health Samurai only to simplify the patient-chart shell. Replace React Router links with `next/link` and `useRouter`; replace donor navigation items with Dashboard, Family, Add report, Search, Export, Help, Settings, and Logout. Apply Bharath Reports tokens and 44px minimum touch targets.

**Do not copy:** donor admin, practitioner, insurance, document, AI, notification, backup, or system-health navigation.

### 7.2 Phone login, onboarding, language, and first self profile

**Bharath Reports targets**

- `app/(auth)/login/page.tsx`
- `components/auth/PhoneOtpForm.tsx`
- `components/onboarding/ConsentStep.tsx`
- `components/onboarding/LanguageStep.tsx`
- `components/family/PersonForm.tsx`
- `lib/data/auth.ts`, `lib/data/onboarding.ts`

**Donor paths**

- MediKeep `frontend/src/components/medical/MantinePatientForm.jsx`
- MediKeep `frontend/src/components/medical/patient-info/PatientFormWrapper.jsx`
- MediKeep `frontend/src/utils/medicalFormFields/shared.js`
- MediKeep `frontend/src/constants/relationshipOptions.js`
- MediKeep `frontend/src/components/shared/LanguageSwitcher.tsx`
- Health Samurai `src/routes/_app/intake-form.tsx`
- Health Samurai `fhir/definitions/questionnaires/basic-info-consent.json`

**Method:** patient form `ADAPT`; phone/OTP and consent implementation `REFERENCE` plus Blue Arrow-native code. Map fields to `profiles`, `families`, `family_memberships`, `persons`, and `consents`, using reviewed RPCs. The first person is relationship `self` and is linked to the authenticated user only through the privileged bootstrap path.

**Do not copy:** username/password login, Google OAuth, SSO, donor sessions, donor consent wording, donor storage calls, or generic open registration. Legally material consent text must be versioned Blue Arrow text and later counsel-reviewed.

### 7.3 Family dashboard and person selection

**Bharath Reports targets**

- `app/(app)/dashboard/page.tsx`
- `app/(app)/people/new/page.tsx`
- `app/(app)/people/[personId]/page.tsx`
- `components/family/PersonSelector.tsx`
- `components/family/PersonCard.tsx`
- `components/family/FamilyDashboard.tsx`

**Donor paths**

- MediKeep `frontend/src/pages/Dashboard.jsx`
- MediKeep `frontend/src/pages/medical/Patient-Info.jsx`
- MediKeep `frontend/src/components/medical/PatientSelector.jsx`
- MediKeep `frontend/src/components/medical/MantinePatientForm.jsx`
- MediKeep `frontend/src/components/medical/patient-info/PatientFormWrapper.jsx`
- Health Samurai `src/routes/_app/patients.tsx`
- Health Samurai `src/routes/_app/patients_.$patientId.tsx`
- Health Samurai `src/lib/patient-utils.ts`

**Method:** `ADAPT`. Preserve the card/list composition, initials, DOB/age presentation, selected-person state, empty states, and add-person affordance. Replace `patient` naming in user-facing copy with `family member` or `person` where appropriate. Replace all donor APIs with `lib/data/persons.ts`. Never show phone numbers stored on medical person rows because Blue Arrow intentionally keeps phone in Auth/invitation boundaries.

**Acceptance:** owner sees only authorized family/person rows; child profile works without an auth identity; unauthorized UUID navigation returns a generic not-found/denied state; no donor API URL remains.

### 7.4 Manual multi-result report entry

**Bharath Reports targets**

- `app/(app)/people/[personId]/reports/new/page.tsx`
- `app/(app)/people/[personId]/reports/[reportId]/page.tsx`
- `components/reports/ReportForm.tsx`
- `components/reports/ResultRowsEditor.tsx`
- `components/reports/ReportCard.tsx`
- `lib/domain/reports.ts`
- `lib/data/reports.ts`

**Primary donor paths**

- MediKeep `frontend/src/pages/medical/LabResults.jsx`
- MediKeep `frontend/src/components/medical/MantineLabResultForm.jsx`
- MediKeep `frontend/src/components/medical/labresults/LabResultFormWrapper.jsx`
- MediKeep `frontend/src/components/medical/labresults/InlineTestComponentEntry.tsx`
- MediKeep `frontend/src/components/medical/labresults/TestComponentBulkEntry.tsx`
- MediKeep `frontend/src/components/medical/labresults/LabResultCard.jsx`
- MediKeep `frontend/src/components/medical/labresults/TestComponentDisplay.tsx`
- MediKeep `frontend/src/utils/medicalFormFields/labResult.js`
- MediKeep `frontend/src/utils/labTestComponentUtils.ts`
- MediKeep `frontend/src/utils/unitConversion.js`

**Method:** `ADAPT`, with maximum source preservation in the row editor, form controls, status display, validation helpers, and tests. Map a donor lab result to Blue Arrow `reports`; map each donor test component to `report_results`. Save the parent report and all results through reviewed table operations or one narrowly scoped transaction RPC. Support numeric and textual results, unit, reference range text, optional low/high range, notes, date, and multiple rows.

**Do not copy:** file/PDF handling, OCR/quick import, LOINC catalog import, practitioner/encounter/treatment relationships, automatic clinical interpretation, critical alerts, US-specific reference claims, or backend endpoints. Any high/low display must be a transparent comparison against a user-entered reference range, never a diagnosis.

### 7.5 Timeline and search

**Bharath Reports targets**

- person timeline inside `app/(app)/people/[personId]/page.tsx`
- `app/(app)/search/page.tsx`
- `components/health/Timeline.tsx`
- `components/health/TimelineItem.tsx`
- `components/health/SearchFilters.tsx`
- `lib/data/timeline.ts`, `lib/data/search.ts`

**Donor paths**

- MediKeep `frontend/src/pages/SearchResults.jsx`
- MediKeep `frontend/src/services/searchService.jsx`
- MediKeep `frontend/src/hooks/useFiltering.js`
- MediKeep `frontend/src/hooks/useSorting.js`
- MediKeep `frontend/src/components/shared/MedicalPageFilters.jsx`
- MediKeep card components for reports, medicines, conditions, and allergies
- Health Samurai patient chart composition in `src/routes/_app/patients_.$patientId.tsx`

**Method:** UI and pure filter/sort utilities `ADAPT`; data service `REFERENCE`. Build Supabase queries under RLS with bounded pagination and escaped search terms. Search only the current user's authorized people. V1 results include report titles/test names, medications, conditions, and allergies.

**Do not copy:** donor global admin search, backend `/api` calls, persistent medical search history, or analytics. Do not put medical terms in URLs; use in-memory/client form state and safe query construction.

### 7.6 Summary, medications, conditions, allergies, and emergency contact

**Bharath Reports targets**

- `app/(app)/people/[personId]/summary/page.tsx`
- `components/health/HealthSummary.tsx`
- `components/health/CrudSection.tsx`
- `components/health/MedicationForm.tsx`
- `components/health/ConditionForm.tsx`
- `components/health/AllergyForm.tsx`
- `components/health/EmergencyContactForm.tsx`
- `lib/data/medications.ts`, `conditions.ts`, `allergies.ts`, `persons.ts`

**Donor paths**

- Health Samurai `src/components/patient-chart/health-section.tsx`
- Health Samurai `src/components/patient-chart/summary-section.tsx`
- Health Samurai `src/routes/_app/health-record.tsx`
- MediKeep `frontend/src/pages/medical/Medication.jsx`
- MediKeep `frontend/src/pages/medical/Conditions.jsx`
- MediKeep `frontend/src/pages/medical/Allergies.jsx`
- MediKeep `frontend/src/pages/medical/EmergencyContacts.jsx`
- MediKeep `frontend/src/components/medical/medications/*`
- MediKeep `frontend/src/components/medical/conditions/*`
- MediKeep `frontend/src/components/medical/allergies/*`
- MediKeep `frontend/src/components/medical/MantineEmergencyContactForm.jsx`
- MediKeep `frontend/src/utils/medicalFormFields/{medication,condition,allergy,emergencyContact}.js`
- MediKeep `frontend/src/utils/medicalPageConfigs/{medications,conditions,allergies}.js`

**Method:** generic CRUD section and summary grid `COPY/ADAPT`; detailed field sets/cards/forms `ADAPT`. Blue Arrow summary is derived from canonical rows rather than storing a second editable narrative copy. Blood group maps to the existing `persons.blood_group` column. Emergency contact is not in the baseline schema; add it only through a reviewed forward migration, with grants, RLS, denial-path, and visibility tests passing before UI reachability.

**Do not copy:** treatment relationships, reminders, practitioner/pharmacy fields, ICD/SNOMED claims not supported by a verified terminology source, donor API calls, or a separate Composition database.

### 7.7 Adult authorization and child guardian flows

**Bharath Reports targets**

- family-member creation/review UI
- `components/family/AuthorizationStatus.tsx`
- `components/family/AdultAuthorizationFlow.tsx`
- `components/family/GuardianAttestation.tsx`
- wrappers around existing invitation/authorization RPCs

**Donor paths**

- MediKeep `frontend/src/components/medical/PatientSharingModal.jsx`
- MediKeep `frontend/src/components/medical/FamilyHistorySharingModal.jsx`
- MediKeep `frontend/src/services/api/invitationApi.js`
- MediKeep `frontend/src/services/api/patientSharingApi.jsx`
- MediKeep `frontend/src/hooks/usePatientPermissions.js`
- Health Samurai relationship display in `src/routes/_app/patients.tsx`

**Method:** UI behavior `REFERENCE/ADAPT`; authorization implementation Blue Arrow-native. The existing `family_invitations`, `person_authorizations`, phone-claim match, replay protection, revoke behavior, adult consent gaps, and age-18 handoff gates remain authoritative.

**Do not copy:** donor permission checks as an authorization boundary, email invitations, family-history sharing semantics, or any client-selected role/owner IDs.

### 7.8 Export, print, and account deletion

**Bharath Reports targets**

- `app/(app)/export/page.tsx`
- `components/export/ExportChooser.tsx`
- `lib/domain/export.ts`
- `lib/data/export.ts`
- account deletion settings UI and existing RPC wrappers

**Donor paths**

- MediKeep `frontend/src/pages/ExportPage.jsx`
- MediKeep `frontend/src/components/medical/DataExport.jsx`
- MediKeep `frontend/src/services/exportService.js`
- MediKeep `frontend/src/utils/printTemplateGenerator.jsx`
- MediKeep `frontend/src/components/reports/CategoryTabs.jsx`
- MediKeep `frontend/src/components/reports/RecordSelector.jsx`
- MediKeep `frontend/src/pages/reports/ReportBuilder.jsx`
- MediKeep `frontend/src/hooks/useCustomReports.js`

**Method:** selection UI, serialization structure, printable layout, and pure utilities `ADAPT`; privileged flow Blue Arrow-native. V1 emits JSON, CSV, and a print view in the browser. Recent reauthentication is mandatory. Export payloads must not traverse Vercel or be stored in browser persistence.

**Do not copy:** donor server export endpoint, PDF generation server, templates stored without RLS, backups, admin export, uploaded documents, or background jobs. Account deletion follows the existing staged Supabase deletion design and trusted non-Vercel Auth Admin worker.

### 7.9 Internationalization, accessibility, and design tokens

**Bharath Reports targets**

- `lib/i18n/config.ts`
- `lib/i18n/locales/{en,te,kn}/*.json`
- `components/ui/LanguageSwitcher.tsx`
- authenticated-app Mantine theme mapped to `app/globals.css` tokens

**Donor paths**

- MediKeep `frontend/src/i18n/config.ts`
- MediKeep `frontend/src/components/shared/LanguageSwitcher.tsx`
- MediKeep `frontend/public/locales/en/*`
- MediKeep responsive and accessibility tests

**Method:** i18n framework and namespace organization `ADAPT`; English strings may be adapted; Telugu and Kannada translations are new and require human review. Keep dates/units locale-aware without transforming stored medical values.

**Do not copy:** unsupported locale lists, machine-generated legally material consent, US-specific terminology, or medical-value persistence in localStorage.

### 7.10 FHIR export boundary

**Bharath Reports targets**

- `lib/fhir/types.ts`
- `lib/fhir/person-to-patient.ts`
- `lib/fhir/report-to-diagnostic-report.ts`
- `lib/fhir/summary-resources.ts`
- `lib/fhir/bundle.ts`
- `tests/fhir/*`

**Donor/package paths**

- `@medplum/fhirtypes@5.1.31` (`PACKAGE`)
- Medplum `packages/core/src/utils.ts` only for individually justified pure helpers
- Medplum `packages/react/src/DiagnosticReportDisplay/DiagnosticReportDisplay.tsx` as display `REFERENCE`
- Health Samurai FHIR resource usage in `server/routes/health-record.ts`, `server/routes/summary.ts`, and `scripts/seed-demo-data.ts`
- Health Samurai `fhir/definitions/questionnaires/*.json` as `REFERENCE`

**Method:** use maintained Medplum FHIR types; write Blue Arrow mapping functions around the existing schema. Initial V1 output should cover Patient, DiagnosticReport/Observation or equivalent reviewed representation, MedicationStatement, Condition, and AllergyIntolerance. The mapping must preserve source text and uncertainty and must not invent clinical codes.

**Do not copy:** generated Health Samurai FHIR type tree, Aidbox client, FHIR server, Google auth, access policies, server routes, AI, documents, consultations, or practitioner workflows.

### 7.11 ABDM readiness after V1

**Targets**

- `tests/fixtures/fhir/abdm/*` only after `FHIR1` is stable
- a future ADR and task for actual ABHA/ABDM connectivity

**Donor paths**

- Nirmitee bundle examples and validation notes

**Method:** `REFERENCE` and synthetic test fixtures. Validate again against current official NHA/NRCES implementation guides before any production claim.

**Do not copy into V1 runtime:** gateway endpoints, ABHA identifiers, consent-manager integration, encryption exchange, or claims of ABDM compliance. ABDM remains explicitly out of V1.

### 7.12 PWA behavior

MediKeep's service-worker setup is `REFERENCE` only. Implement the Blue Arrow PWA shell afresh because the cache boundary is security-critical. Cache public/static assets and the empty app shell only. Never cache authenticated HTML/RSC payloads, Supabase responses, medical JSON, exports, or user-specific pages. `PW1` must include automated offline/cache inspection.

## 8. Explicit exclusions by repository

### MediKeep exclusions

- Entire Python/FastAPI backend, Alembic migrations, SQLAlchemy models as executable code, JWT/SSO auth, admin superuser paths, backup/restore code, activity payloads, uploads, document managers, OCR/parsers, Paperless/Papra, notifications/reminders, insurance, equipment, injuries, symptoms, procedures, treatment plans, practitioner/practice/pharmacy management, US-specific lab parsers, and donor service worker.
- Backend models may be read for field discovery only.

### Health Samurai PHR exclusions

- Bun server, Aidbox, PostgreSQL session migration, Google OAuth, custom `PhrUser`, Aidbox access policies, generated FHIR types, documents, OpenAI processing, copilot, consultations, practitioner/admin roles, and server-side patient API.

### Medplum exclusions

- Medplum server, app, auth, Redis, bots, subscriptions, AWS/CDK/Terraform, hosted service, full React package, clinician/provider workflows, scheduling, billing/claims, and GraphQL backend.

### ABDM example exclusions

- No production identifiers, no live gateway integration, and no assertion that third-party example bundles are officially certified.

### Repositories not to clone for implementation

- Fasten OnPrem: archived, GPL-3.0, Angular/Go/SQLite, and direct EHR retrieval removed.
- OpenEMR: GPL, clinic/practice-management product, PHP, experimental patient portal API.
- OpenMRS/Bahmni: institution/provider workflows, Java/OpenMRS platform, fragmented or reciprocal licensing surfaces.
- CDAC MyHealthRecord: no reusable license file and no maintenance since 2017.
- HealthLog: current PolyForm Noncommercial license conflicts with intended commercial use.

## 9. Ordered execution waves

Only move to the next wave when the current wave's acceptance evidence is committed or explicitly recorded.

### Wave R0 — acquire and govern upstreams (`UP0`)

1. Add `.upstream/` to `.gitignore`.
2. Add the reproducible fetch script and verify all pins/licenses.
3. Add notices, source registry, and adaptation log.
4. Record baseline `npm test`, lint, typecheck, database-test status without changing product behavior.

**Exit:** a fresh agent can recreate the exact upstream source set; no upstream code is deployed.

### Wave R1 — compatibility and client boundary (`UP1`, `ARCH1` foundation)

1. Add pinned Supabase, Mantine, icons, i18n, FHIR-types, and test dependencies in a dedicated branch.
2. Add the authenticated client-only provider shell and brand theme.
3. Port only PageHeader, EmptyState, LoadingState, and a minimal navigation shell.
4. Add architecture tests that fail on medical Supabase imports in server files.

**Exit:** build/lint/typecheck/component tests pass; landing page is unchanged; no medical data exists.

### Wave R2 — browser data layer and auth/onboarding (`AU1`, `AU2`, `ON1`, `UI1`)

1. Implement the one browser Supabase client and typed data/RPC modules.
2. Implement invite-only phone OTP, session/logout, consent/language/self bootstrap.
3. Port the patient/person form shell and language switcher.
4. Prove all auth failure responses are generic and no service role exists in app/Vercel config.

**Exit:** synthetic user reaches their empty dashboard through reviewed Auth/RLS.

### Wave R3 — family dashboard (`DS1`, `VF1`)

1. Port the responsive shell, dashboard cards, person selector, and person profile layout.
2. Connect only through Blue Arrow data modules.
3. Add two-family denial and UI wrong-person navigation tests.

**Exit:** self/child/adult placeholder flows work with synthetic data and correct authority.

### Wave R4 — reports and timeline (`VF2`)

1. Port/adapt MediKeep lab/report components and pure utilities.
2. Implement multi-row create/edit/delete transaction behavior.
3. Add timeline and bounded search.
4. Port relevant form/component tests and add RLS failure UI tests.

**Exit:** full manual report journey works on mobile and desktop with no file upload or clinical interpretation.

### Wave R5 — health summary (`VF3`)

1. Port the generic health CRUD section and MediKeep forms/cards.
2. Implement medications, conditions, allergies, emergency contact, and derived summary.
3. Add empty/error/loading/edit/delete and cross-tenant tests.

**Exit:** the frozen V1 summary is complete and accessible.

### Wave R6 — authorization, export, deletion, help (`VF4`, `VF5`, `VF6`)

1. Build Blue Arrow-native adult/child authorization on existing RPCs; reuse donor UI ideas only.
2. Port export selection and print layout; generate JSON/CSV/print in browser after recent auth.
3. Connect staged account deletion and PII-free help/feedback.

**Exit:** all high-risk flows pass recent-auth, revocation, replay, audit-metadata, and failure-state tests.

### Wave R7 — i18n, accessibility, PWA, FHIR (`I18N1`, `PW1`, `FHIR1`)

1. Complete EN/TE/KN namespaces and human review.
2. Complete keyboard, screen-reader, contrast, focus, and mobile audits.
3. Implement and inspect the non-medical PWA cache.
4. Add client-side FHIR export mapping and synthetic validation tests.

**Exit:** no missing translation keys, no serious accessibility failures, no medical cache entries, valid reviewed FHIR export fixtures.

### Wave R8 — independent hardening and launch gates (`REV1`, `LA1`, `LA2`)

Follow the existing master plan: clean integration, independent auth/RLS review, Vercel boundary proof, hosted dev compatibility, restore/kill-switch drills, legal text, production synthetic E2E, and only then the invited pilot.

## 10. Subagent operating model

The orchestrating LLM owns sequencing, integration, and final judgment. Subagents perform bounded tasks in isolated worktrees. No subagent receives production credentials or deploy permission.

### 10.1 Required roles

| Role | Responsibility | May edit |
|---|---|---|
| Upstream/provenance agent | Fetch script, pins, licenses, notices, adaptation log | `.gitignore`, `scripts/fetch-upstreams*`, provenance/notices only |
| UI foundation agent | Mantine/client shell, theme, navigation primitives | app-shell/providers/components only |
| Data-boundary agent | Browser Supabase client and typed data/RPC modules | `lib/supabase`, `lib/data`, related unit tests |
| Feature-slice agent | One vertical slice from UI through typed data layer | Only named slice paths and tests |
| FHIR agent | Medplum package use and export mappers | `lib/fhir`, FHIR tests/fixtures |
| i18n/a11y agent | EN/TE/KN, accessibility and responsive behavior | i18n, styles, accessibility tests |
| Security reviewer | Fresh-context adversarial review; no feature authorship | tests/docs or review findings; fixes delegated separately where practical |
| Integration agent/orchestrator | Resolve conflicts, rerun full suite, update evidence | Integration branch only |

Security-critical authors and reviewers must differ. Avoid parallel edits to `package.json`, `package-lock.json`, shared route layouts, Supabase migrations, or global CSS. Parallelize only disjoint feature directories after the data and design contracts are frozen.

### 10.2 Mandatory prompt header for every implementation agent

Every subagent instruction must include:

```text
Read completely before editing:
- PROJECT.md
- docs/plan/MASTER-PLAN.md
- docs/plan/UPSTREAM-REUSE-PLAN.md
- docs/plan/TASKS.md
- docs/architecture/ADR-002-vercel-supabase.md
- docs/security/THREAT-MODEL.md
- docs/production/LAUNCH-GATES.md
- supabase/README.md

Work only on task <ID> in an isolated branch/worktree.
Use only the upstream repository/path/pin listed for <ID>.
Preserve Blue Arrow's browser-to-Supabase/RLS boundary.
Do not add medical server fetches, Server Actions, middleware auth, service-role use,
medical logging, browser persistence, file upload, OCR, AI, ABHA, doctor workflows,
or other out-of-scope features.
Update docs/provenance/ADAPTATION-LOG.md for every copied/adapted file.
Run the task's tests and report exact commands/results, changed files, upstream paths,
known limitations, and security assumptions. Do not deploy or use real data.
```

The task-specific prompt then supplies: objective, allowed target paths, donor paths, reuse class, schema mapping, acceptance criteria, required tests, and files that must not change.

### 10.3 Required handoff from every subagent

Each completed branch must include:

1. Exact changed-file list.
2. Exact upstream pin/path per copied/adapted file.
3. What remained identical and what materially changed.
4. Dependency additions and why each is necessary.
5. Security-boundary checklist.
6. Tests run and results.
7. Screenshots only with synthetic data when UI changed.
8. Unresolved risks or follow-up tasks.

The orchestrator rejects branches that say only “implemented” without this evidence.

## 11. Per-slice definition of done

A reused slice is done only when:

- it uses the Blue Arrow schema and typed browser data layer;
- all donor endpoints, auth, storage, logging, branding, and out-of-scope routes are removed;
- provenance is recorded;
- the license/notice obligation is satisfied;
- loading, empty, denied, validation, network-error, and success states exist;
- mobile and desktop layouts pass;
- keyboard and screen-reader basics pass;
- no medical values appear in URLs, logs, analytics, localStorage, IndexedDB, service-worker caches, or Vercel traffic;
- component/unit tests pass;
- multi-user RLS/HTTP denial tests still pass where the slice touches data;
- `npm run build`, `npm run lint`, `npm run typecheck`, and relevant tests pass from a clean lockfile;
- a separate reviewer approves security-critical changes.

## 12. Project-level definition of done

The upstream-reuse program is complete when all frozen V1 journeys work end to end with synthetic data:

1. invited phone user signs in;
2. user accepts versioned consent and creates self;
3. user adds a child with guardian attestation;
4. adult authorization can be requested, accepted, revoked, and denied after revocation;
5. user creates a multi-result report and sees it on the correct timeline;
6. user manages medicines, conditions, allergies, blood group, and emergency contact;
7. authorized search returns only permitted people/records;
8. recent-auth export produces JSON, CSV, print, and FHIR without server transit;
9. account deletion follows the staged design and becomes write-locked immediately;
10. English, Telugu, and Kannada critical journeys pass;
11. no medical data crosses Vercel or enters persistent browser caches/logs;
12. independent review and all applicable launch gates pass.

Reusing more upstream code is not a success metric. Shipping the correct, secure V1 with less unnecessary original code is the metric.
