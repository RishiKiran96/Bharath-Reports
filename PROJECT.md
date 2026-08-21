# Project Blue Arrow 🏛️

**Codename:** Project Blue Arrow
**Headquarters:** `C:\Users\risky\Documents\Project Blue Arrow`

This folder is the central headquarters for all Project Blue Arrow work.

## Mission

Bharath Reports — a mobile-first personal + family health-record platform for India
(public brand: **Bharath Reports**; internal codename: **Blue Arrow**). Currently a
responsive one-page landing-page prototype plus a locally tested Supabase schema/RLS foundation. (No cloud database is linked; OTP, account UI, and health-record product flows are not live yet.)

> **📖 Start here:** [`HANDOVER.md`](./HANDOVER.md) — full project knowledge base
> synthesised from 9 ChatGPT/Codex planning sessions (identity, legal, tech stack,
> data model, flows, SMS/DLT, roadmap). Raw transcripts: `output/chatgpt-shares/`.

## Contents

| Path | What it is |
|------|-----------|
| `README.md` | Runtime, Vercel, Supabase, and local test instructions |
| `app/` | Next.js app — `page.tsx` (content), `globals.css` (brand styling) |
| `public/` | Logos (`bharath-reports-logo.png`, `bharath-reports-mark.png`) + favicons |
| `supabase/` | Authoritative SQL migrations, RLS tests, local config, and data runbook |
| `db/` | Typed Drizzle schema mirror only (no runtime database connection) |
| `docs/` | Accepted architecture, production checklist, backlog, threat model, and launch gates |
| `scripts/`, `tests/` | Legacy VPS rollback operations and standard Next.js runtime tests |
| `bharath-reports-landing.zip` | Original project archive (kept intact) |
| `screenshots/` | Design reference screenshot (`BharathReports.png`) |
| `original-copies/` | Loose duplicate copies rescued from Downloads |

## Conventions

- All Project Blue Arrow files live in this folder.
- New work-in-progress goes in the source tree (`app/`, `public/`, …).
- Archives and references go in clearly-named subfolders.
