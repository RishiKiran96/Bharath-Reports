# Project Blue Arrow 🏛️

**Codename:** Project Blue Arrow
**Headquarters:** `C:\Users\risky\Documents\Project Blue Arrow`

This folder is the central headquarters for all Project Blue Arrow work.

## Mission

Bharath Reports — a mobile-first personal + family health-record platform for India
(public brand: **Bharath Reports**; internal codename: **Blue Arrow**). Currently a
responsive one-page landing-page prototype. (Work in progress: no backend, OTP
delivery, account creation or health-record storage yet.)

> **📖 Start here:** [`HANDOVER.md`](./HANDOVER.md) — full project knowledge base
> synthesised from 9 ChatGPT/Codex planning sessions (identity, legal, tech stack,
> data model, flows, SMS/DLT, roadmap). Raw transcripts: `output/chatgpt-shares/`.

## Contents

| Path | What it is |
|------|-----------|
| `README.md` | Landing page README (build/preview/deploy via Cloudflare Workers + OpenNext) |
| `app/` | Next.js app — `page.tsx` (content), `globals.css` (brand styling), `api/health` (worker health endpoint) |
| `public/` | Logos (`bharath-reports-logo.png`, `bharath-reports-mark.png`) + favicons |
| `scripts/`, `tests/` | Deploy helpers (legacy VPS) and runtime tests |
| `bharath-reports-landing.zip` | Original project archive (kept intact) |
| `screenshots/` | Design reference screenshot (`BharathReports.png`) |
| `original-copies/` | Loose duplicate copies rescued from Downloads |

## Conventions

- All Project Blue Arrow files live in this folder.
- New work-in-progress goes in the source tree (`app/`, `public/`, …).
- Archives and references go in clearly-named subfolders.
