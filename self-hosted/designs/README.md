# Bharath Reports — design versions

Two independent designs for the same brand. `v1` is the live Next.js app
(`app/`, runs on `http://localhost:5173`). `v2` is a Hallmark redesign,
built as a self-contained static page.

## v2 — "Register" (Hallmark)

- **Folder:** `designs/v2/` — `index.html` + `tokens.css` + `styles.css`
- **Concept:** soft, editorial, "snappy government website" — a calm
  health-record register for older users on mobile.
- **Theme:** Almanac (cool slate palette · Hanken Grotesk · IBM Plex Mono labels)
- **Macrostructure:** Long Document (official-notice prose with one exhibit)
- **Nav:** N6 masthead · **Footer:** Ft4 colophon

### Open it

Easiest — just open the file in a browser:

```
designs/v2/index.html
```

Or serve it next to v1 for a clean side-by-side comparison:

```bash
# v1 (already running): npm run dev            → http://localhost:5173
# v2:
npx serve designs/v2 -l 5174                    → http://localhost:5174
# or, if Python is available:
python -m http.server 5174 --directory designs/v2
```

### What changed vs v1

| | v1 (Next.js app) | v2 (Hallmark) |
|---|---|---|
| Colour | hex, coral + sage | OKLCH tokens, slate-blue accent |
| Display type | Georgia serif | Hanken Grotesk sans |
| Hero | italic `<em>` emphasis | roman, weight-led |
| Sections | card grid, rounded cards | hairline rules, prose |
| Nav | pill CTA bar | institutional masthead |
| Footer | 3-column | mono colophon |
| Structure | marketing rhythm | document register |
