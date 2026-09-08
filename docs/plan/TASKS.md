# Bharath Reports V1 — delegated execution backlog

> Orchestrator: **GPT-5.6 Sol**. Every implementation uses an isolated worktree/branch and manual review. Security-critical author and reviewer differ.

Status: `PAUSED` · `NEXT` · `TODO` · `ACTIVE` · `REVIEW` · `BLOCKED-HUMAN` · `DONE` · `SUPERSEDED`

> **Paused / superseding direction (2026-09-02):** Do not execute the remaining Vercel/Supabase backlog below. [`ADR-003`](../architecture/ADR-003-single-vps-self-hosted.md) selects a single fully self-hosted Bharath Reports VPS deployment: Nginx, Next.js, a project-owned API/auth layer, and private PostgreSQL. When work resumes, preserve the present Git history and create a new self-hosted branch from `7699a0a`. Write the replacement implementation backlog and threat model before starting code.

| ID | Status | Deliverable | Delegate | Depends | Gate |
|---|---|---|---|---|---|
| SH0 | PAUSED | Create and approve the replacement single-VPS API/auth/data/deployment/security backlog | Founder + orchestrator | ADR-003 | — |
| P0 | DONE | Cloudflare Workers ADR recorded then superseded | Orchestrator/founder | — | — |
| P1 | DONE | Accept Wix DNS + Vercel `bom1` + Supabase Mumbai ADR | Orchestrator/founder | P0 | — |
| CF1 | SUPERSEDED | OpenNext/Workers spike (`8f8313e`, audit-only, never merge) | DeepSeek V4 Pro | P0 | — |
| V1 | DONE | Standard Next/Vercel static+CSR runtime; `bom1` sanitized health, headers, env example, tests | GPT-5.6 Luna + Sol review | P1 | A |
| DB1 | REVIEW | Supabase migration, typed mirror, deny-by-default RLS; clean local reset + 114 pgTAP assertions + PostgREST JWT/invite probes pass; hosted-dev compatibility still gated | DeepSeek draft + GPT-5.6 Terra/Luna/Sol | P1 | A |
| UP0 | DONE | Reproducible pinned shallow/sparse clones for MediKeep, Health Samurai PHR, Medplum, ABDM fixtures; `.upstream/` ignore; fetch script; license verification; notices/source registry/adaptation log | Provenance subagent + orchestrator review | V1 | A |
| UP1 | DONE | Authenticated client-only compatibility baseline: pinned Supabase/Mantine/i18n/FHIR/test dependencies, brand theme, minimal reused shell primitives, architecture guardrails | UI foundation subagent + separate boundary review | UP0, V1 | A |
| SEC1 | SUPERSEDED | Cloudflare-oriented threat model baseline | Kimi K3 | P0 | — |
| SEC2 | DONE | Adapt threat model/gates for Vercel previews, DPA sensitive-data boundary, logs, GitHub, env isolation | GPT-5.6 Luna + Sol review | SEC1, P1 | A/B/C |
| H1 | BLOCKED-HUMAN | Vercel Pro account/2FA/spend controls/selected-repo access; wait to import | Founder | checklist §3 | A |
| H2 | BLOCKED-HUMAN | Supabase Pro production Mumbai + synthetic dev, 2FA, CLI auth, refs only | Founder | checklist §2 | A |
| H3 | BLOCKED-HUMAN | DLT PE/header/templates + MSG91 chain/credits/spend controls | Founder | checklist §7 | B |
| INT1 | TODO | Review/integrate V1, DB1, SEC2; clean build/lint/types/tests/secret scan | Orchestrator | V1, DB1, SEC2 | A |
| GH0 | DONE | Push reviewed Vercel/docs foundation to private GitHub `main` (`6349e67`) | Orchestrator | V1, SEC2 | A |
| GH1 | TODO | Commit/push independently reviewed DB foundation to `main` | Orchestrator | DB1, DB3 | A |
| VE1 | BLOCKED-HUMAN | Import private repo into Vercel Pro; production branch main | Founder + orchestrator | GH1, H1 | A |
| VE2 | TODO | Generated-URL synthetic deploy; prove `bom1`, health, no-store, PII-free logs, rollback | Orchestrator | VE1 | A |
| ARCH1 | TODO | Static analysis/runtime test proves no medical Supabase access in Vercel server code or functions and no medical browser persistence/cache | Separate reviewer | UP1, AU1 | A/B |
| DB2 | TODO | Link development project safely; apply migration; run isolation/advisor/lint tests | Orchestrator | INT1, H2 | A |
| DB3 | TODO | Independent adversarial review of policies/functions/grants; fix and rerun | Separate Pro/Kimi | DB2 | A |
| DNS1 | BLOCKED-HUMAN | Add exact Vercel-provided `app` DNS record in Wix; no NS/apex edits | Founder | VE2 | A |
| VE3 | TODO | Verify `app` DNS/TLS, apex isolation, Vercel cache/log/rollback smoke | Orchestrator | DNS1 | A |
| AU1 | DONE | Browser Supabase client/session and typed data modules, CSR app shell/logout; no Vercel medical SSR/middleware; no upstream auth/backend | DeepSeek V4 Pro | INT1, UP1 | A |
| AU2 | DONE | Invite allowlist + CAPTCHA + rate limits + generic responses + dev-OTP dual kill | DeepSeek V4 Pro | AU1, DB3 | A/B |
| AU3 | REVIEW | MSG91 Send SMS Hook, signed verification, DLT mapping, tests | DeepSeek V4 Pro | AU2, H3 | B |
| ON1 | DONE | Privileged self/family bootstrap + versioned consent API/RPC | DeepSeek V4 Pro | AU1, DB3 | B |
| DS1 | DONE | Bharath Reports mobile design system and route contract using the accepted MediKeep/Health Samurai shell donors; EN/TE/KN namespace contract | Kimi K3 | UP1 | B |
| UI1 | DONE | Blue Arrow-native phone/OTP + consent/language/self onboarding; adapt donor patient/intake UI only | DeepSeek V4 Flash | AU2, ON1, DS1 | B |
| VF1 | DONE | Adapt donor dashboard/person selector/chart into family dashboard + person permissions slice through Blue Arrow data modules | DeepSeek V4 Flash | ON1, DS1, UP1 | B |
| VF2 | DONE | Adapt MediKeep lab components into reports CRUD/multi-results + timeline/search; exclude uploads/OCR/interpretation | DeepSeek V4 Flash | VF1 | B |
| VF3 | DONE | Adapt Health Samurai generic health section and MediKeep cards/forms into derived summary/allergy/condition/medication/emergency-contact slice | DeepSeek V4 Flash | VF1 | B |
| VF4 | TODO | Blue Arrow-native adult authorization + child guardian grant/revoke; donor sharing UI is reference only | DeepSeek V4 Pro | AU3, VF1 | B |
| VF5 | TODO | Adapt MediKeep export/report-selection/print UI; browser-only JSON/CSV/print + Blue Arrow deletion + recent-auth enforcement | DeepSeek V4 Pro | VF2, VF3, AU3 | B |
| VF6 | TODO | Feedback/help with PII-free notification | DeepSeek V4 Flash | AU1, DS1 | B |
| FHIR1 | TODO | Client-side FHIR R4 export boundary using `@medplum/fhirtypes@5.1.31` and reviewed mappings for person/reports/medicines/conditions/allergies; synthetic validation only | FHIR subagent + separate clinical/standards review | VF2, VF3, UP1 | B |
| PW1 | TODO | Blue Arrow-native PWA shell only; donor service workers are reference; prove API/RSC/medical data never caches | DeepSeek V4 Flash | DS1, VF1, VF2, VF3, VF4, VF5, VF6 | B |
| I18N1 | TODO | Adapt donor i18n framework; complete human-reviewed EN/TE/KN legal/UI coverage and accessibility audit | Kimi K3 | UI1, VF1, VF2, VF3, VF4, VF5, VF6 | B |
| OPS1 | TODO | Restore, migration/rollback compatibility, maintenance/read-only/OTP kill switches | Orchestrator | DB2, VE2 | A/B |
| LEG1 | BLOCKED-HUMAN | Counsel-reviewed privacy/consent/terms/grievance/CERT-In/vendor posture | Founder/counsel | draft text | B |
| REV1 | TODO | Fresh-context provenance/dependency/auth/RLS/Vercel-cache/a11y/FHIR/security review; close P0/P1 | Kimi/Qwen + human recommended | all Gate-B code, FHIR1 | B |
| LA1 | TODO | Production synthetic E2E; Gate A evidence; reset before pilot | Orchestrator | VE3, DB3, OPS1 | A |
| LA2 | TODO | Gate B evidence, 3-carrier OTP, restore/kill-switch drill, invited pilot | Founder/orchestrator | H3, LEG1, REV1, LA1 | B |
| LA3 | TODO | Pilot report, external assessment, public Gate C | Founder/orchestrator | 7-day pilot | C |

## Integration rules

1. Agent branches never receive cloud credentials and never deploy.
2. The Cloudflare branch is not a source for the Vercel merge.
3. Orchestrator reviews every diff and reruns from a clean lockfile.
4. Preview builds use only synthetic dev Supabase configuration; untrusted PRs get no production values.
5. Medical payloads and queries never enter Vercel SSR, Server Components, middleware, Server Actions, route handlers, logs, or analytics; this is tested, not assumed.
6. No migration reaches production before development tests and independent RLS review.
7. App rollback must be compatible with the current database migration; never roll code back across an incompatible schema blindly.
8. Any Vercel contract-boundary, isolation, secret, OTP, cache, restore, or environment-separation failure blocks real data; cut features instead of waiving it.
9. Every copied/adapted upstream file must match an accepted pin/path in `UPSTREAM-REUSE-PLAN.md` and be recorded in `docs/provenance/ADAPTATION-LOG.md`; untracked donor code is rejected.
10. Upstream auth, backend, migrations, server routes, storage, logging, OCR, AI, doctor/admin workflows, and permission checks never replace Blue Arrow implementations.
