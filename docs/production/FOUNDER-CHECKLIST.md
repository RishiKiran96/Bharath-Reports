# Founder checklist — Vercel + Supabase production setup

> Canonical as of 2026-08-20. Never paste a password, access token, database URL, service-role key, OTP/SMS secret, or recovery code into chat or GitHub.

## 1. Wix DNS — leave it alone now

Keep the confirmed live records:

```text
A      @      169.58.181.221
CNAME  www    bharathreports.com
```

- [ ] Do not edit Wix nameservers.
- [ ] Do not remove or proxy the apex/`www` records.
- [ ] Do not add an `app` record until Vercel displays the exact required record.
- [ ] Leave Cloudflare onboarding pending; do not purchase Workers Paid.

The VPS coming-soon page remains the public apex and rollback surface.

## 2. Supabase — do now

- [ ] Sign in/create the Supabase account and enable 2FA; save recovery codes in a password manager.
- [ ] Create a founder-owned organization.
- [ ] Create `bharath-reports-production`:
  - Region: **Mumbai / South Asia (`ap-south-1`)**.
  - Plan: **Pro**.
  - Unique strong database password stored only in the password manager.
- [ ] Confirm spend controls/notifications and managed backups.
- [ ] Create `bharath-reports-dev` in Mumbai for synthetic-only local/preview use. It may use Free; if the dashboard shows an unexpected paid compute charge, stop before confirming and report the quoted price.
- [ ] From the project folder run:

  ```bash
  npx supabase login
  ```

- [ ] Send the orchestrator only:
  - production project reference;
  - development project reference;
  - confirmation that production shows Mumbai/South Asia and Pro.

Do not send the database password, access token, connection string, service-role key, or recovery codes.

## 3. Vercel account — do now; wait before importing

- [ ] Create/sign into Vercel using the founder's GitHub account and enable 2FA/security notifications.
- [ ] Use a **Pro** team for production. Vercel's official Hobby terms restrict it to personal, non-commercial use; Bharath Reports is a product. Current documented Pro base is US$20/month plus possible usage/tax/FX.
- [ ] Configure spend notifications and a low explicit usage limit; do not leave the documented default US$200 on-demand budget unreviewed.
- [ ] Ensure Vercel has access only to the private `riskyrun/Project-Blue-Arrow` repository (not every repository, if GitHub offers selected-repo access).
- [ ] Stop before importing/deploying until the orchestrator says **Vercel runtime ready**. Current `main` still contains the old experimental build scaffold.
- [ ] Optionally authenticate this laptop after creating the account:

  ```bash
  npx vercel login
  ```

- [ ] Tell the orchestrator: `Vercel account ready`.

No Vercel project IDs or tokens need to be pasted into chat.

## 4. Vercel project import — wait for orchestrator go

After the standard Next.js runtime is reviewed, committed, and pushed:

- [ ] In Vercel choose **Add New → Project** and import `riskyrun/Project-Blue-Arrow`.
- [ ] Project name: `bharath-reports` (or report any collision before choosing another).
- [ ] Framework preset: Next.js; root directory: repository root.
- [ ] Production branch: `main`.
- [ ] Verify Function region is **Mumbai (`bom1`)**. The repository will also enforce this in `vercel.json`; do not accept the default `iad1` for server functions.
- [ ] Do not add production Supabase values manually until the orchestrator supplies the exact variable names and environment scoping.
- [ ] Keep previews protected and synthetic-only.
- [ ] Leave Vercel Web Analytics/Speed Insights and request-body logging disabled unless a later privacy review approves a PII-free configuration.
- [ ] Deploy the generated `*.vercel.app` URL first; do not attach `app.bharathreports.com` yet.

The orchestrator will smoke-test home, `/api/health`, security/no-store headers, logs, region, and rollback.

## 5. `app.bharathreports.com` — wait for tested preview

- [ ] Add `app.bharathreports.com` in Vercel Project → Domains.
- [ ] Copy the exact DNS type/name/value Vercel displays.
- [ ] Add that exact record in Wix DNS.
- [ ] Do not copy the example `cname.vercel-dns.com` unless Vercel actually displays it for this project.
- [ ] Send the orchestrator the record type/name/value shown and confirm after saving.

The orchestrator will verify public DNS, certificate, HTTPS, application response, and apex isolation before declaring the subdomain live.

## 6. Environment-variable rule

Vercel will eventually receive only environment-appropriate client/runtime configuration:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
```

These are public client identifiers; authorization still depends on Auth + RLS. Under the accepted architecture, **do not create `SUPABASE_SERVICE_ROLE_KEY` in Vercel**. Database passwords, MSG91 credentials, DLT identifiers/secrets, and privileged Supabase secrets stay in Supabase/provider secret management.

Vercel's current DPA prohibits sensitive/special-category Customer Data. The authenticated Vercel deployment is therefore a static/client-rendered shell: medical data goes directly between the browser and Supabase. Do not enable any Vercel feature that captures request bodies or medical values, and do not add medical SSR, Server Actions, or Vercel API routes without explicit written vendor approval plus legal/security review.

Preview variables point only to `bharath-reports-dev`; production variables point only to `bharath-reports-production`.

## 7. DLT + MSG91 — start now (longest dependency)

- [ ] Register the operating identity as a DLT Principal Entity and retain the PE ID.
- [ ] Apply for preferred six-character header `BHARPT` (fallback only if the portal rejects it).
- [ ] Create MSG91 with 2FA and map its telemarketer chain to the PE.
- [ ] Register separate login OTP and service/security templates; marketing is separate and optional.
- [ ] Buy a small initial balance and configure spend/low-balance alerts.
- [ ] Never use a personal SIM or purchased phone-number list.

Infrastructure can launch with synthetic data while this runs. Real health data remains blocked until the exact approved route works through MSG91 on real carriers.

## Production means three different states

1. **Infrastructure:** Vercel + Supabase live, synthetic data only.
2. **Invited pilot:** real data only after RLS/family denial tests, OTP/DLT, the Vercel sensitive-data boundary/vendor review, consent, no-cache/log, restore, and kill-switch gates pass.
3. **Public:** only after pilot evidence and independent security/legal review.
