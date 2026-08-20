# Bharath Reports landing page

A one-page, responsive landing-page prototype for Bharath Reports — a
mobile-first personal + family health-record platform for India.

**Production runtime:** full-stack Next.js on **Cloudflare Workers** via the
official [OpenNext Cloudflare](https://opennext.js.org/cloudflare) adapter,
pinned to a reproducible toolchain (see "Build & deploy" below).

## Develop locally

Prerequisite: Node.js 22 or newer.

```bash
npm install        # or: npm ci (from the committed lockfile)
npm run dev        # regular Next.js dev server (fast HMR)
```

Open the local address printed in the terminal. `next dev` is integrated with
the OpenNext adapter (`initOpenNextCloudflareForDev()` in `next.config.ts`),
so local development can access Worker bindings exactly as production will.

## Easy editing

- `app/page.tsx` — all page text, sections, cards and login behaviour
- `app/globals.css` — colours, typography, spacing and responsive styling
- `public/bharath-reports-mark.png` — cropped logo mark
- `public/bharath-reports-logo.png` — full supplied logo

The main brand colours are CSS variables at the top of `app/globals.css`, so
the whole page can be recoloured in one place.

## Current prototype behaviour

- Responsive desktop and mobile navigation
- Smooth navigation between sections
- Interactive mobile-number login panel
- Basic phone-number validation
- No backend, OTP delivery, account creation or health-record storage yet

## Build, preview, deploy

All commands are manual — nothing deploys on its own.

```bash
npm run build:cf   # production OpenNext build → .open-next/ (worker + assets)
npm run preview    # build + serve the exact production artifact in local
                   # workerd (wrangler dev) — the same runtime as Cloudflare
npm run cf-typegen # regenerate cloudflare-env.d.ts from wrangler.jsonc
npm run deploy:cf  # build + deploy to Cloudflare Workers (MANUAL, see below)
npm run test       # build:cf + artifact tests
npm run test:preview # build:cf + real-runtime smoke test (/api/health + home)
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
```

### First deploy (one-time human steps)

1. `npx wrangler login` — authenticate Wrangler to the Cloudflare account.
2. `npm run deploy:cf` — deploys `bharath-reports` to
   `https://bharath-reports.<your-subdomain>.workers.dev`.

`wrangler.jsonc` deliberately contains **no** account ID, custom domain, DB
URLs, or secrets. Pointing `app.bharathreports.com` at the Worker is a later
step (add the route/domain to `wrangler.jsonc` or via `wrangler deploy --env`
with per-environment config) — it requires no code change.

### Secret-handling rule

- Secrets are **never** committed to git. `.env*`, `.dev.vars` and
  `cloudflare-env.d.ts` are gitignored.
- Local/preview variables go in `.dev.vars` (see `.dev.vars.example`);
  production secrets go through `npx wrangler secret put <NAME>`.
- The VPS/legacy deploy scripts and any handoff notes must follow the same
  rule: no tokens, keys, or DB URLs in tracked files.

## Caching rules (health data)

**Health data must never be cached.** The rules are centralised:

- `/api/:path*` → `Cache-Control: no-store` (+ `Pragma: no-cache`), applied by
  the OpenNext routing layer from `next.config.ts`. Every API route inherits
  this; the `/api/health` route also sets `Cache-Control: no-store` itself
  (defense in depth).
- When authenticated/medical pages land (e.g. `/reports/...`, `/family/...`),
  add their path patterns to `NO_STORE_SOURCES` in `next.config.ts` — do not
  cache them per-route.
- No R2 incremental cache / ISR / tag cache is configured (`open-next.config.ts`
  leaves all OpenNext caching overrides empty on purpose). Revisit only with
  an explicit product decision for **non-medical** content.
- Only static build artifacts are cached: `public/_headers` marks
  `/_next/static/*` immutable for one year.

## Security headers (production)

Applied centrally by the routing layer (see `next.config.ts`):

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), ...`

A Content-Security-Policy is intentionally not set yet: Next.js 16 inlines its
hydration bootstrap scripts, so a correct CSP needs a per-request nonce from
middleware — that lands with the auth milestone.

## Legacy VPS deployment (rollback only)

The previous deployment path (Node app on the Contabo VPS behind nginx) is
**legacy** since the CF1 runtime conversion:

- `scripts/deploy.sh` — kept for rollback to the VPS path, clearly marked
  LEGACY in its header. It references the removed vinext build chain, so it
  will fail on commits after CF1; roll the VPS repo back to tag
  `deploy-20260820-135354` to use it.
- `scripts/monitor-install.sh` — uptime watchdog for the legacy VPS site,
  likewise kept only while that path is live.
- `coming-soon/` — the static under-construction page served by the VPS; not
  part of the Worker runtime.

## Integration notes (CF1)

- `@opennextjs/cloudflare` 1.20.2 requires Next `>=16.2.11`; this repo pins
  `next@16.2.12` (with `eslint-config-next` to match) and `wrangler@4.92.0`
  (≥ 4.59.2 needed for the Next 16.1+ `setImmediate` workerd fix).
- The adapter imports `esbuild` from the project root, so `esbuild@0.27.3` is
  pinned as a devDependency to guarantee hoisting (wrangler 4.92 wants
  `^0.27.0` while `@opennextjs/aws` pins exact `0.25.4`; without the root pin
  both get nested and the adapter CLI fails to resolve `esbuild`).
- `compatibility_date` is pinned to `2026-05-22`: the newest date supported by
  the workerd binary bundled with wrangler 4.92 (local `npm run preview`), and
  recent enough to avoid OpenNext's stale-date warning. Bump it when wrangler
  is upgraded.

## License

This project is licensed under the **Business Source License 1.1** (BUSL-1.1) — see the [LICENSE](LICENSE) file for details.

The "Bharath Reports" name, logos, and brand assets are reserved by Sri Balaji Health Group / Rishi Kiran.
