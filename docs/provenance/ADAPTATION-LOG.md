# Adaptation log

> **Status:** Active. One row per Bharath Reports file that copies or
> substantially adapts upstream donor code. Integration rule 9: every
> copied/adapted file must match an accepted pin/path in
> [`UPSTREAM-REUSE-PLAN.md`](../../docs/plan/UPSTREAM-REUSE-PLAN.md) and be
> recorded here; untracked donor code is rejected.
> **Registry:** [`UPSTREAM-SOURCES.md`](UPSTREAM-SOURCES.md) · **Notices:**
> [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md)

Columns:

- **Local path** — Bharath Reports file (or `PACKAGE` for consumed dependencies)
- **Upstream source** — repository short name, commit pin prefix, upstream path
- **Class** — `COPY` / `ADAPT` / `PACKAGE` / `REFERENCE` / `EXCLUDE`
- **Material modifications** — what changed beyond import/type/naming/styling/formatting
- **Reviewer** — who reviewed the adaptation
- **Date**

Upstream names and pins:

- `medikeep` = afairgiant/MediKeep @ `0638d50…` (Apache-2.0)
- `healthsamurai-phr` = HealthSamurai/phr @ `b2f88ca3…` (MIT)
- `medplum` = medplum/medplum @ `b29db2f4…` (Apache-2.0)
- `abdm-fhir-examples` = Nirmitee-tech/abdm-fhir-bundle-examples @ `3bb42ccf…` (MIT)

## Entries

| Local path | Upstream source | Class | Material modifications | Reviewer | Date |
|---|---|---|---|---|---|
| `components/ui/EmptyState.tsx` | `medikeep` `frontend/src/components/shared/EmptyState.jsx` | ADAPT | TypeScript; prop-types removed; action allowed in icon variant; plum token colour | orchestrator (UP1) | 2026-08-21 |
| `components/ui/LoadingState.tsx` | `medikeep` `frontend/src/components/shared/MedicalPageLoading.jsx` | ADAPT | TypeScript; prop-types removed; plum loader colour | orchestrator (UP1) | 2026-08-21 |
| `components/ui/PageHeader.tsx` | `medikeep` `frontend/src/components/layout/PageHeader.jsx` | ADAPT | Next App Router (`next/link`, `useRouter`) replaces react-router; AuthContext/admin logic removed; Mantine primitives; brand styling | orchestrator (UP1) | 2026-08-21 |
| `components/ui/LanguageSwitcher.tsx` | `medikeep` `frontend/src/components/shared/LanguageSwitcher.tsx` | ADAPT | EN/TE/KN options; Mantine SegmentedControl; only non-medical storage key `bharath.language` | orchestrator (UP1) | 2026-08-21 |
| `lib/i18n/config.ts` | `medikeep` `frontend/src/i18n/config.ts` | ADAPT | Blue Arrow namespaces (`common`, `nav`); EN/TE/KN; synchronous init for client shell | orchestrator (UP1) | 2026-08-21 |
| `components/app-shell/AppShell.tsx` | `medikeep` `frontend/src/components/navigation/ResponsiveNavigation.jsx`; `healthsamurai-phr` `src/components/app-layout.tsx` | ADAPT | Mantine AppShell; Next App Router; Blue Arrow nav; no admin/theme-toggle surface; light-only theme | orchestrator (UP1) | 2026-08-21 |
| `components/app-shell/DesktopSidebar.tsx` | `medikeep` `frontend/src/components/navigation/DesktopSidebar.jsx`; `healthsamurai-phr` `src/components/app-sidebar.tsx` | ADAPT | `next/link` + `usePathname` replace react-router; Blue Arrow sections only; brand styling; 44px targets | orchestrator (UP1) | 2026-08-21 |
| `components/app-shell/MobileNavigation.tsx` | `medikeep` `frontend/src/components/navigation/MobileNavigation.jsx` | ADAPT | Next App Router; Blue Arrow sections; theme toggle removed; brand styling | orchestrator (UP1) | 2026-08-21 |
| `components/app-shell/nav-config.ts` | `medikeep` `frontend/src/config/navigation.config.js` | REFERENCE | Blue Arrow-native nav model; donor items replaced (Dashboard/Search/Export/Help/Settings) | orchestrator (UP1) | 2026-08-21 |
| `lib/theme.ts` | `medikeep` `frontend/src/theme.js` (Mantine theme setup) | REFERENCE | Blue Arrow plum/mauve tokens from HANDOVER §2; Mantine `createTheme` mapping | orchestrator (UP1) | 2026-08-21 |
| `tests/components/ui-primitives.test.tsx` | `medikeep` `frontend/src/components/shared/EmptyState.test.jsx` patterns | ADAPT | Testing Library patterns ported for the adapted components | orchestrator (UP1) | 2026-08-21 |
| `components/auth/PhoneOtpForm.tsx` | Blue Arrow-native (donor auth excluded by reuse plan) | REFERENCE | Phone OTP + enumeration-safe generic responses; model adapted from donor session shape | orchestrator (UI1/AU2) | 2026-08-21 |
| `app/(auth)/login/page.tsx`, `start/page.tsx` | Blue Arrow-native | REFERENCE | Invite-linked, invite-only, generic failures; no donor auth/sessions | orchestrator (UI1/AU2) | 2026-08-21 |
| `app/(app)/onboarding/page.tsx` | `medikeep` `MantinePatientForm` fields; `healthsamurai-phr` `intake-form` flow | ADAPT | Stepper Language→Consent→Self profile; Blue Arrow bootstrap RPC + consent texts; no practitioner/photo/upload | orchestrator (UI1/ON1) | 2026-08-21 |
| `lib/domain/consent-texts.ts` | Blue Arrow-native (draft; counsel review pending = LEG1) | REFERENCE | Versioned EN/TE/KN consent wording | orchestrator (ON1) | 2026-08-21 |
| `lib/data/*`, `lib/supabase/browser.ts`, `lib/domain/types.ts` | Blue Arrow-native; typed mirror of Supabase schema | REFERENCE | Browser-only typed data layer; never server-imported | orchestrator (AU1) | 2026-08-21 |
| `components/auth/TurnstileCaptcha.tsx` | Provider-neutral CAPTCHA (Supabase-supported Turnstile/hCaptcha) | REFERENCE | Client widget feeding token to `signInWithOtp` | orchestrator (AU2) | 2026-08-21 |
| `supabase/functions/send-sms/index.ts` | Supabase Auth Send SMS Hook (trusted non-Vercel) | REFERENCE / Blue Arrow-native | allowlist + daily cap + kill switches + MSG91 (DLT-gated); dev fixed-OTP dual kill | orchestrator (AU3) | 2026-08-21 |
| `lib/domain/filtering.ts` | `medikeep` `hooks/useFiltering.js` + `hooks/useSorting.js` | ADAPT | pure TS comparator/search/sort (no React state); donor filter surface trimmed to Blue Arrow fields | orchestrator (VF2/DS1) | 2026-08-21 |
| `components/family/PersonCard.tsx` | `medikeep` `components/medical/PatientSelector.jsx` + `pages/medical/Patient-Info.jsx` | ADAPT | initials avatar/DOB-age/relationship card; "family member" naming; Next links; typed repos | orchestrator (VF1) | 2026-08-21 |
| `app/(app)/dashboard/page.tsx`, `app/(app)/people/*` | `medikeep` `pages/Dashboard.jsx` chart shell; `healthsamurai-phr` `patients.tsx`/`patients_.$patientId.tsx` | ADAPT | Blue Arrow family dashboard + person profile/timeline; no donor admin/practitioner UI | orchestrator (VF1/VF2) | 2026-08-21 |
| `components/reports/ResultRowsEditor.tsx` + `ReportForm.tsx` + report pages | `medikeep` `labresults/InlineTestComponentEntry.tsx` + `TestComponentBulkEntry.tsx` + `MantineLabResultForm.jsx` | ADAPT | multi-row editor adapted to report_result columns; no catalog/upload/OCR/encounter | orchestrator (VF2) | 2026-08-21 |
| `components/health/Timeline.tsx` | `healthsamurai-phr` `patients_.$patientId.tsx` chart | ADAPT | unified reverse-chronological feed; Blue Arrow kinds | orchestrator (VF2) | 2026-08-21 |
| `app/(app)/search/page.tsx`, `lib/data/search.ts` | `medikeep` `pages/SearchResults.jsx`/`services/searchService.jsx` | ADAPT/REFERENCE | in-memory authed search; no persistent history, no URL terms | orchestrator (VF2) | 2026-08-21 |
| `components/health/CrudSection.tsx` + summary page | `healthsamurai-phr` `health-section.tsx`/`summary-section.tsx`; `medikeep` medications/conditions/allergies forms | ADAPT | generic list+modal CRUD; derived summary; no treatment/reminder fields | orchestrator (VF3) | 2026-08-21 |
