# Bharath Reports V1 — delegated execution backlog

> Orchestrator: **GPT-5.6 Sol**. Every implementation uses an isolated worktree/branch and manual review. Security-critical author and reviewer differ.

Status: `TODO` · `ACTIVE` · `REVIEW` · `BLOCKED-HUMAN` · `DONE` · `SUPERSEDED`

| ID | Status | Deliverable | Delegate | Depends | Gate |
|---|---|---|---|---|---|
| P0 | DONE | Cloudflare Workers ADR recorded then superseded | Orchestrator/founder | — | — |
| P1 | DONE | Accept Wix DNS + Vercel `bom1` + Supabase Mumbai ADR | Orchestrator/founder | P0 | — |
| CF1 | SUPERSEDED | OpenNext/Workers spike (`8f8313e`, audit-only, never merge) | DeepSeek V4 Pro | P0 | — |
| V1 | ACTIVE | Standard Next/Vercel static+CSR runtime; `bom1` sanitized health, headers, env example, tests | GPT-5.6 Luna | P1 | A |
| DB1 | ACTIVE | Supabase migration, Drizzle Postgres schema, deny-by-default RLS, isolation harness | GPT-5.6 Terra (finishing draft) | P1 | A |
| SEC1 | SUPERSEDED | Cloudflare-oriented threat model baseline | Kimi K3 | P0 | — |
| SEC2 | ACTIVE | Adapt threat model/gates for Vercel previews, DPA sensitive-data boundary, logs, GitHub, env isolation | GPT-5.6 Luna | SEC1, P1 | A/B/C |
| H1 | BLOCKED-HUMAN | Vercel Pro account/2FA/spend controls/selected-repo access; wait to import | Founder | checklist §3 | A |
| H2 | BLOCKED-HUMAN | Supabase Pro production Mumbai + synthetic dev, 2FA, CLI auth, refs only | Founder | checklist §2 | A |
| H3 | BLOCKED-HUMAN | DLT PE/header/templates + MSG91 chain/credits/spend controls | Founder | checklist §7 | B |
| INT1 | TODO | Review/integrate V1, DB1, SEC2; clean build/lint/types/tests/secret scan | Orchestrator | V1, DB1, SEC2 | A |
| GH1 | TODO | Commit/push reviewed foundation to protected `main` | Orchestrator | INT1 | A |
| VE1 | BLOCKED-HUMAN | Import private repo into Vercel Pro; production branch main | Founder + orchestrator | GH1, H1 | A |
| VE2 | TODO | Generated-URL synthetic deploy; prove `bom1`, health, no-store, PII-free logs, rollback | Orchestrator | VE1 | A |
| ARCH1 | TODO | Static analysis/runtime test proves no medical Supabase access in Vercel server code or functions | Separate reviewer | V1, AU1 | A/B |
| DB2 | TODO | Link development project safely; apply migration; run isolation/advisor/lint tests | Orchestrator | INT1, H2 | A |
| DB3 | TODO | Independent adversarial review of policies/functions/grants; fix and rerun | Separate Pro/Kimi | DB2 | A |
| DNS1 | BLOCKED-HUMAN | Add exact Vercel-provided `app` DNS record in Wix; no NS/apex edits | Founder | VE2 | A |
| VE3 | TODO | Verify `app` DNS/TLS, apex isolation, Vercel cache/log/rollback smoke | Orchestrator | DNS1 | A |
| AU1 | TODO | Browser Supabase client/session, CSR app shell/logout; no Vercel medical SSR/middleware | DeepSeek V4 Pro | INT1 | A |
| AU2 | TODO | Invite allowlist + CAPTCHA + rate limits + generic responses + dev-OTP dual kill | DeepSeek V4 Pro | AU1, DB3 | A/B |
| AU3 | TODO | MSG91 Send SMS Hook, signed verification, DLT mapping, tests | DeepSeek V4 Pro | AU2, H3 | B |
| ON1 | TODO | Privileged self/family bootstrap + versioned consent API/RPC | DeepSeek V4 Pro | AU1, DB3 | B |
| DS1 | TODO | Mobile design system, route wireframes, EN/TE/KN i18n contract | Kimi K3 | P1 | B |
| UI1 | TODO | Phone/OTP + onboarding vertical slice | DeepSeek V4 Flash | AU2, ON1, DS1 | B |
| VF1 | TODO | Dashboard + family/person permissions slice | DeepSeek V4 Flash | ON1, DS1 | B |
| VF2 | TODO | Reports CRUD/multi-results + timeline/search slice | DeepSeek V4 Flash | VF1 | B |
| VF3 | TODO | Summary/allergy/condition/medication slice | DeepSeek V4 Flash | VF1 | B |
| VF4 | TODO | Adult authorization + child guardian grant/revoke | DeepSeek V4 Pro | AU3, VF1 | B |
| VF5 | TODO | Export + account deletion + recent-auth enforcement | DeepSeek V4 Pro | VF2, AU3 | B |
| VF6 | TODO | Feedback/help with PII-free notification | DeepSeek V4 Flash | AU1, DS1 | B |
| PW1 | TODO | PWA shell only; prove API/RSC/medical data never caches | DeepSeek V4 Flash | DS1, VF* | B |
| I18N1 | TODO | EN/TE/KN legal/UI coverage and accessibility audit | Kimi K3 | UI1, VF* | B |
| OPS1 | TODO | Restore, migration/rollback compatibility, maintenance/read-only/OTP kill switches | Orchestrator | DB2, VE2 | A/B |
| LEG1 | BLOCKED-HUMAN | Counsel-reviewed privacy/consent/terms/grievance/CERT-In/vendor posture | Founder/counsel | draft text | B |
| REV1 | TODO | Fresh-context auth/RLS/Vercel-cache/a11y/security review; close P0/P1 | Kimi/Qwen + human recommended | all Gate-B code | B |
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
