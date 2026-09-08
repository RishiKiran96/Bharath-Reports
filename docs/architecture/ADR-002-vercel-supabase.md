# ADR-002 — Wix DNS + Vercel Mumbai + Supabase Mumbai

- **Status:** Superseded by ADR-003 (2026-09-02); retained as historical context only
- **Date:** 2026-08-20
- **Decision owner:** Founder
- **Orchestrator:** GPT-5.6 Sol

## Context

Cloudflare successfully imported the live records, but `bharathreports.com` is registered directly through Wix and the Wix UI exposes its authoritative NS records as non-editable. The domain currently remains delegated to `ns0.wixdns.net` and `ns1.wixdns.net`. Therefore the intended immediate Cloudflare authoritative-DNS and Workers custom-domain setup cannot be completed cleanly.

Wix does allow ordinary records such as A and CNAME. Vercel can attach an externally managed subdomain using the exact record shown by its dashboard, so the application does not need a registrar transfer or nameserver change.

## Decision

### Domains and hosting

- **Wix** remains registrar and authoritative DNS.
- `bharathreports.com` remains an apex `A` record to `169.58.181.221`.
- `www.bharathreports.com` remains a CNAME to `bharathreports.com`.
- The existing VPS continues serving the static coming-soon page at apex and `www` as an independent rollback surface.
- **Vercel** hosts the standard Next.js application, initially on a generated Vercel deployment URL and later at `app.bharathreports.com`.
- The `app` DNS record is added in Wix only after Vercel displays the required value. It must never be guessed from an example.
- Cloudflare authoritative DNS, Workers, and Workers Paid are deferred. No nameserver change is attempted now.

### Runtime, region, and sensitive-data boundary

- Use standard Next.js App Router supported natively by Vercel; remove vinext/OpenAI Sites and do not use OpenNext/Wrangler.
- Vercel serves public pages and a **static/client-rendered authenticated app shell**. Public content may use static generation or SSR, but Vercel Functions, Server Components, Server Actions, middleware, and route handlers must not receive or fetch medical payloads.
- The browser talks directly to Supabase for authentication and health data using the publishable/anon key plus the user's JWT. Client route hiding is UX only; RLS is the security boundary.
- Pin any sanitized, non-medical Vercel Functions to **Mumbai (`bom1`, corresponding to `ap-south-1`)**, because Vercel's documented default for new projects is `iad1` in the United States.
- Authenticated app-shell responses are `private, no-store`; medical data is excluded entirely from Vercel caches, logs, analytics, request URLs, and function payloads.

This boundary is required because Vercel's current DPA Schedule 1 section 6 states that customers are prohibited from including sensitive data or special categories of data in Customer Data. Medical records are therefore treated as prohibited from Vercel's processing plane unless Vercel gives explicit written contractual approval and counsel confirms it. Vercel Pro and a Mumbai Function region do not waive this restriction.

### Backend and authorization

- **Supabase Pro Mumbai/South Asia** provides PostgreSQL, Auth, RLS, Data API, managed backups, and narrowly scoped server-side functions/RPCs.
- Supabase phone Auth replaces custom OTP/session tables.
- Browser-to-Supabase requests use the Supabase publishable/anon key plus the user's JWT. PostgreSQL RLS using `auth.uid()` is the tenant boundary.
- The Supabase `service_role` key is not placed in browser code or any Vercel environment. Privileged medical operations live behind reviewed Supabase-side functions/RPCs.
- Production SMS uses a Supabase Send SMS Hook and MSG91 only after DLT approval and carrier testing.
- Supabase's current DPA explicitly contemplates special-category health data, while its terms require a separate BAA for HIPAA-defined PHI. Gate B requires counsel to confirm the applicable Indian/non-HIPAA posture; this plan does not claim a HIPAA or DPDP certification.

### Environments and delivery

```text
local development → private GitHub → Vercel preview → Vercel production
```

- Development and preview use a separate Supabase development project with synthetic users/data only.
- Production uses `bharath-reports-production`, but remains synthetic-only until the real-data launch gate passes.
- Production deploys originate from protected `main`. Preview builds from untrusted branches receive no production secrets or data.
- Configuration is scoped in Vercel by Development/Preview/Production. Real `.env*` files and provider secrets never enter Git or chat.

### Vercel plan and spend

Vercel's official Hobby documentation restricts Hobby to personal, non-commercial use. Bharath Reports is a product, so production uses **Vercel Pro**, currently documented at **US$20/month base** with US$20 usage credit, plus possible usage/tax/FX. Spend alerts and a low explicit limit are required. Supabase Pro is approximately US$25/month before tax/compute variation. Expected base is therefore about US$45/month before SMS, taxes, and overages.

### Safety state

A deployment is not permission to collect health data. Stages remain:

1. Vercel + Supabase production infrastructure with synthetic data.
2. Invite-only real-data pilot after OTP/DLT, RLS isolation, adult/child authorization, the Vercel sensitive-data boundary and contract review, no-cache/log, consent, restore, and incident gates.
3. Public launch after pilot evidence and independent security/legal review.

## Consequences

### Benefits

- Immediate custom subdomain without nameserver or registrar changes.
- Native Next.js builds, previews, HTTPS, and rollback.
- Direct browser-to-Supabase access avoids routing medical data through another server; `bom1` keeps any sanitized Vercel functions in India.
- Apex landing and app deployment fail independently.

### Trade-offs and risks

- Higher base cost than Workers Paid.
- Preview deployments and GitHub integration add supply-chain and environment-isolation risk.
- Vercel's DPA restriction means the no-medical-data boundary is contractual as well as technical; accidental SSR, Server Action, API, logging, or analytics capture is a launch blocker.
- Vercel remains a processor for account/request metadata and deployment data; a Mumbai function and database do not guarantee that every support/logging path is India-only.
- Vercel production and database migrations have separate rollback systems; app rollback must remain schema-compatible.
- Wix remains an operational dependency until a later registrar transfer.

## Revisit trigger

Reassess Cloudflare only after Wix transfer/name-server capability is explicitly verified and there is a concrete benefit worth a migration. Do not instruct the founder to buy Workers Paid or edit Wix nameservers based only on the old timeline.
