# SEC1 — Independent threat model and real-data launch gates

> **SUPERSEDED AS A HOSTING-SPECIFIC TASK.** SEC2 adapts its output from Cloudflare to Vercel; retain this brief only for audit history.

You are an independent security/product-risk reviewer working in the `agent/security-gates` git worktree for Bharath Reports. The parent orchestrator is GPT-5.6 Sol. Do not deploy, authenticate, access secrets, modify app code, or touch paths outside this worktree.

## Context
Bharath Reports is a solo-founder, mobile-first personal/family health-record product in India. Production target: Next.js on Cloudflare Workers; Supabase Pro Mumbai for Auth/Postgres/RLS/backups; MSG91 custom SMS path after DLT. Initial users: 30–50 invited adults. Medical values are manually entered. No OCR/images/AI/payments. EN/TE/KN. Existing app is only a prototype. The founder wants production quickly but real health data must have a defensible safety gate.

Create two concise, actionable documents:
1. `docs/security/THREAT-MODEL.md` — assets, actors, trust boundaries, abuse cases, ranked threats, mitigations, residual risks. Cover tenant/family isolation, adult/minor authorization, OTP abuse/SIM swap, stolen sessions, service-role leakage, Cloudflare caching/logging, Supabase RLS bypass, exports/deletion, backups, support/ntfy leakage, supply chain, admin access, and incident response.
2. `docs/production/LAUNCH-GATES.md` — binary gates separated into (a) infrastructure production with synthetic data, (b) invited real-data pilot, and (c) public launch. Include exact evidence/artifacts required, owner, rollback/kill switch, and explicit no-go conditions. Include DLT/MSG91, two-user RLS tests, re-auth for destructive/export actions, dev OTP compile/runtime kill, secrets rotation, restore drill, legal/privacy/grievance texts, monitoring without PII, rate limits/Turnstile/spend alerts, vulnerability/dependency checks, and qualified human review recommendation.

Requirements:
- Be critical and specific, not generic compliance boilerplate.
- Distinguish engineering controls from legal advice; do not claim compliance certification.
- Reflect DPDP/CERT-In/data-residency uncertainties honestly.
- Define a minimal fast path that does not weaken isolation or OTP safety.
- Keep both docs practical enough to execute as checklists.
- Commit the two documents on `agent/security-gates` with a conventional commit.

At end report commit hash, top five no-go gates, and any architecture concern needing immediate escalation. Concise.