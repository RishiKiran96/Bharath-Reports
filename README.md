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

## Project direction — paused pending self-hosted restart

[`ADR-003`](./docs/architecture/ADR-003-single-vps-self-hosted.md) is the binding direction for future work:

- Use the single registered `bharathreports` VPS only—no Vercel, hosted Supabase, or self-hosted Supabase components.
- Nginx will front a self-hosted Next.js web application and a project-owned API/authentication layer; PostgreSQL remains private to the server.
- Start the resumed implementation from Git commit `7699a0a`, the last commit before the former Vercel/Supabase architecture. Preserve all current Git history and branches as reference; do not reset or delete them.
- The existing `vercel.json`, `supabase/`, Supabase browser client, and cloud-specific security/deployment material are archival reference only and must not be used by the new runtime.
- Before implementation resumes, write the replacement API authorization, authentication/OTP, database, backup/restore, deployment, monitoring, and threat-model plan.

The app remains pre-launch and synthetic-data-only until the self-hosted launch gates are defined and passed.

## PWA shell (installable, offline-incapable)

- `public/manifest.webmanifest` — standards-compliant web app manifest. The installed app opens on
  the non-sensitive sign-in shell (`start_url: "/login"`) and never touches authenticated or medical
  routes. `app/layout.tsx` links the manifest and exposes theme/apple web-app metadata.
- The shell is deliberately **offline-incapable**: there is no service worker, Workbox, `next-pwa`,
  or runtime cache, because caching could persist medical data. Public/static assets will be served by
  the self-hosted Nginx/Next.js deployment without app-side offline storage.
- Icons: self-contained SVGs plus square 192/512px PNG launcher icons and a 180px Apple touch icon
  live under `public/icons/`. Regenerate them after the brand mark changes with
  `node scripts/generate-pwa-icons.mjs`.
- `tests/architecture/pwa-shell.test.mjs` fails the build if a service worker, runtime cache, or
  forbidden browser persistence is introduced, and verifies the manifest/start-route is appropriate.
  `tests/architecture/medical-plane.test.mjs` also bans the Cache API in application source.

## Source layout

- `app/page.tsx` and `app/globals.css` — preserved landing-page content and styling
- `app/api/health/route.ts` — sanitized, no-store health check
- `next.config.ts` — central security headers and no-store rules for `/api/*`, authenticated shells, and invite-bearing auth routes
- `public/` — supplied logo, PWA manifest, and public assets
- `supabase/` — archived former database/auth design; not part of the self-hosted runtime
- `db/` + `drizzle.config.ts` — archived typed mirror for the former design
- `coming-soon/` — current static site on the Bharath Reports VPS

## VPS deployment

The current VPS serves the coming-soon page. The future self-hosted app deployment will be designed
from scratch under ADR-003; do not run the retained legacy deployment/monitor scripts until that design
has been reviewed and replaced.

## License

Bharath Reports uses an **open-core licensing model**. Privacy verification tools use Apache-2.0, selected data collection and processing libraries use AGPL-3.0-only with a commercial alternative, and the remaining project-owned source uses the [Bharath Reports Source-Available License](LICENSE). See the [licensing scope and terms](LICENSING.md), [privacy commitments](PRIVACY.md) and [contributor agreement](CLA.md).
