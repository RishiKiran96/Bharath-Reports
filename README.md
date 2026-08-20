# Bharath Reports landing page

A one-page, responsive landing-page prototype for Bharath Reports.

## Open it locally

Prerequisite: Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open the local address printed in the terminal.

## Easy editing

- `app/page.tsx` — all page text, sections, cards and login behaviour
- `app/globals.css` — colours, typography, spacing and responsive styling
- `public/bharath-reports-mark.png` — cropped logo mark
- `public/bharath-reports-logo.png` — full supplied logo

The main brand colours are CSS variables at the top of `app/globals.css`, so the whole page can be recoloured in one place.

## Current prototype behaviour

- Responsive desktop and mobile navigation
- Smooth navigation between sections
- Interactive mobile-number login panel
- Basic phone-number validation
- No backend, OTP delivery, account creation or health-record storage yet

## Database foundation (Supabase + PostgreSQL)

The data layer now lives in this repo:

- **`supabase/README.md`** — schema, deny-by-default RLS policy model, privileged
  RPCs, trust boundary, migration/test/deletion guidance (start here).
- **`supabase/migrations/`** — the SQL source of truth (applied via Supabase CLI,
  never by drizzle-kit).
- **`supabase/tests/`** — pgTAP isolation suite (two-user/family matrix); run with
  `npm run db:test`.
- **`db/`** — Drizzle typed mirror (`db/schema.ts`, `db/index.ts`) for app code.

No backend routes exist yet; the landing page does not touch the database.

## Production check

```bash
npm run build
```

## Deploying to the live site (bharathreports.com)

One command from this laptop (after committing your changes):

```bash
bash scripts/deploy.sh
```

It pushes to GitHub, pulls + installs + builds + restarts on the VPS, then
checks the live site is healthy. Flags: `--no-install` (skip `npm ci` for pure
content changes), `--no-push`, `--allow-dirty`. Every successful deploy is
tagged `deploy-<timestamp>` for easy rollback.

## Uptime monitoring

```bash
bash scripts/monitor-install.sh
```

Installs a 2-minute watchdog on the VPS that auto-restarts the site on failure
and pushes a phone alert (free ntfy app — no account needed). See the
UptimeRobot note in the script for an optional web dashboard with e-mail alerts.

## License

This project is licensed under the **Business Source License 1.1** (BUSL-1.1) — see the [LICENSE](LICENSE) file for details.

The "Bharath Reports" name, logos, and brand assets are reserved by Sri Balaji Health Group / Rishi Kiran.

