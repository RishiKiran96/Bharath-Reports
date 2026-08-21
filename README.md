# Bharath Reports

A one-page landing page for Bharath Reports, a private place to organise family health records. The
current page is preserved as a public marketing page; OTP and health-record storage are not enabled.

## Local development

Prerequisite: Node.js 22 or newer.

```bash
npm ci
npm run dev
```

Open the local address printed by Next.js. Other checks:

```bash
npm run build
npm run start
npm run lint
npm run typecheck
npm test
```

`npm test` builds first, starts a bounded local `next start` process, checks `/api/health`, security
headers, and home rendering, then always stops the process. It does not use production data or secrets.

## Vercel runtime

- This is a standard Next.js app: `next dev`, `next build`, and `next start`.
- `vercel.json` sets sanitized Node Functions to `bom1` (Mumbai). Medical traffic bypasses Vercel and goes browser-to-Supabase.
- Connect the private GitHub repository to Vercel. Production deploys from `main`; previews are
  synthetic-only and must use a separate non-production Supabase project.
- Vercel hosts public/static marketing pages and a client-rendered authenticated app shell only.
  Medical payloads must go directly from the browser to Supabase under RLS. Do not add medical Vercel
  API routes, Server Actions, or SSR data fetching. `/api/health` is a sanitized operational check only.
- The Supabase service-role key is never a frontend or Vercel runtime variable. Use only the public
  client names/placeholders in [`.env.example`](./.env.example); privileged work stays Supabase-side.
- Add the exact app DNS record shown by the Vercel dashboard to Wix. Never guess a CNAME target and do
  not change nameservers.
- Vercel Hobby is for personal, non-commercial use. Production requires Vercel Pro (currently listed
  at US$20/month base with usage credit); do not rely on Hobby for this service. No plan has been
  purchased by this repository.
- Content Security Policy is intentionally deferred until the authenticated client and its allowed
  origins are fixed; adding it prematurely can break Next.js. Treat CSP as an authentication launch
  milestone, not as permission to send medical data through Vercel.

Official Vercel references checked for this setup:
[function regions](https://vercel.com/docs/functions/configuring-functions/region),
[project configuration](https://vercel.com/docs/project-configuration),
[environment variables](https://vercel.com/docs/environment-variables),
[Pro plan](https://vercel.com/docs/plans/pro-plan), and
[Data Processing Addendum](https://vercel.com/legal/dpa).

## Supabase database foundation

- [`supabase/README.md`](./supabase/README.md) documents the schema, trust boundary, privileged RPCs, deletion flow, and known real-data blockers.
- `supabase/migrations/` is the only deployable schema source: five ordered PostgreSQL migrations with FORCE RLS, explicit grants, metadata-only audit triggers, and separate private/outreach schemas.
- `supabase/tests/` contains a multi-user/two-family denial suite. On a local, **unlinked** Supabase stack it currently passes 114 pgTAP assertions plus real PostgREST probes for signed/anonymous/wrong-role claims, phone mismatch, acceptance, and replay:

  ```bash
  npm run db:test
  ```

- `db/schema.ts` is a typed Drizzle mirror only; it has no runtime database client and must never apply migrations.
- No migration has been linked or pushed to a cloud project. Adult consent/withdrawal, age-18 handoff, and owner-deletion impact remain explicit Gate-B blockers before real health data.

## Source layout

- `app/page.tsx` and `app/globals.css` — preserved landing-page content and styling
- `app/api/health/route.ts` — sanitized, no-store health check
- `next.config.ts` — central security headers and no-store rules for `/api/*` and `/app/*`
- `public/` — supplied logo and public assets
- `supabase/` — authoritative SQL migrations, local config, runbook, and pgTAP tests
- `db/` + `drizzle.config.ts` — typed schema mirror and local drift aid only
- `coming-soon/` — static apex rollback page for the existing VPS

## VPS rollback path (legacy)

The apex and `www` remain on the existing VPS coming-soon page. `scripts/deploy.sh` and
`scripts/monitor-install.sh` are retained as **legacy VPS application/monitoring scripts** for that
rollback path; they do not deploy the Vercel app and are not part of the Vercel workflow. Do not run
them as a substitute for the Vercel GitHub integration.

## License

This project is licensed under the **Business Source License 1.1** (BUSL-1.1) — see the [LICENSE](LICENSE) file.
