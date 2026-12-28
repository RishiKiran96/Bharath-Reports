# FRONTEND — self-hosted Next.js runtime (F1 slice)

Status: synthetic pilot only. No real health data, no SMS delivery, no legal-ready consent.

## Runtime
- Plain Next.js 16 (App Router, TypeScript, standalone output). No Cloudflare/Vite/Vinext/Wrangler/Drizzle/Supabase anywhere in the active dependency graph (`package.json`, `package-lock.json`, `npm audit`: 0 vulnerabilities, runtime and dev).
- Dev/start bind **loopback only**: `127.0.0.1:4101`. Public TLS termination is nginx's job (ops/).
- `next.config.ts` rewrites `/api/v1/:path*` same-origin to `API_INTERNAL_ORIGIN` (default `http://127.0.0.1:4102`). Startup throws unless the origin is a loopback `http://` URL; browser-visible env is never consulted.
- Security headers on every route: CSP (self-only, inline scripts/styles for Next bootstrap, **no external scripts/fonts**), `Referrer-Policy: same-origin`, `nosniff`, `X-Frame-Options: DENY`. `/login`, `/records` and `/admin` (plus `/admin/*`) additionally send `Cache-Control: private, no-store`.
- `proxy.ts` (Next 16 Proxy, Node runtime) forwards allowlisted pageviews (`/`, `/login`, `/records`) server-side to the self-hosted Umami collection endpoint. No browser tracker script, cookies, query strings, admin routes or API calls are forwarded.
- Baseline Cloudflare-era files remain in `build/`, `worker/`, `db/`, `examples/`, `scripts/`, `drizzle*`, `vite.config.ts`, excluded from tsconfig/eslint/tests. `app/chatgpt-auth.ts` was **moved** (not deleted) to `archive/frontend-baseline/chatgpt-auth.ts`.

## Scripts
`dev` / `build` / `start` / `typecheck` (tsc) / `lint` (eslint, scoped to app + components/self-hosted + lib/api + tests/self-hosted) / `test` (node:test on `tests/self-hosted/*.test.*`, native TS type stripping; legacy `tests/rendered-html.test.mjs` is not run).

## Routes
- `/` — preserved landing content (plum palette, Hallmark-derived design tokens, footer). Old in-page prototype "link number" form removed; the rotating-quote JS was replaced with a static tagline (no persisted quote-rotation logic). CTAs link to `/login`.
- `/login` — phone (+91, digits only) + invite token → `POST /auth/otp/request` → OTP step → `POST /auth/otp/verify` → redirect `/records`. Invite token lives **only in the request body** (also password-type input, `autocomplete=off`). Honest states: 429, 503, generic errors; success/failure of request is not an existence oracle and the UI does not fake success. No OTP auto-fill, none displayed. Synthetic-pilot warning shown.
- `/records` — client fetches `/session` → `/people` → self reports. Self-profile form with **affirmative consent checkbox pinned to version `pilot-v1`**; report create (title/date/lab/notes + 1..n typed results) and delete; JSON export via explicit download (`Blob` + `URL.revokeObjectURL`); logout clears **all** in-memory health/form state before routing to `/login`. 401 anywhere → full state wipe + redirect. Loading/error/empty states; outstanding requests aborted on logout/unmount; epoch guard prevents state updates after session change.
- `/admin` — Control Centre (password + TOTP MFA, separate admin session cookie, backend-enforced authorization). Tabs: Overview, Usage, Feedback inbox, Infrastructure, Security; time ranges today/7d/30d/90d; light/dark theme; responsive branded UI. All API calls same-origin `/api/v1/admin/*` via the typed client; no browser storage; no external URLs.

## API client
`lib/api/client.ts` — small typed wrapper mirroring `API-CONTRACT.md` exactly: `credentials: 'same-origin'`, `cache: 'no-store'`, JSON errors → typed `ApiClientError{status,code}`, network failures → safe generic message, aborts propagate. No Supabase, no storage, no service worker, no third-party analytics, no token handling. Admin methods cover session/login/MFA/logout, overview, usage, feedback list/update/GitHub, infrastructure, security and CSV export.

## Accessibility / i18n
All inputs labeled, ≥44–52px touch targets, `role="alert"`/`role="status"` feedback, visible focus. Landing copy retained verbatim; new `/login`+`/records` UI is **English-only** — this is a documented translation backlog, not fake translations.

## Tests (`tests/self-hosted/`)
- `api-client.test.ts` — mocked fetch: same-origin/no-store/credentials, JSON body on mutations, 204 handling, error envelope → typed error, non-JSON fallback, network→generic, abort passthrough, URL-encoding of path IDs.
- `architecture.test.mjs` — source scans of the active graph only: no Supabase/Vercel/Cloudflare/Wrangler/Drizzle/Vite, no localStorage/sessionStorage/indexedDB/serviceWorker/analytics, no external URLs, no invite token in URLs, consent version check, logout-clears-state-before-redirect ordering.

## Known gaps (honest)
- No rendered-browser mobile (320/375/414/768) checks — no browser automation available in this run. CSS is mobile-first but unverified visually.
- No UI E2E against a live API (backend runs independently; integration is R1).
- CSP uses `'unsafe-inline'` for Next's inline bootstrap script (no per-request nonce without middleware); flagged for R1 review.
- Quote rotation on the landing hero was dropped rather than re-implemented; translation backlog for the new app screens.
- Consent text is honest but **not legal-ready** (per plan, pilot-gated).
- `npm audit fix` was applied during lockfile creation; result 0/0. R1 should re-audit the final lockfile.
