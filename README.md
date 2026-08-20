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

## Production check

```bash
npm run build
```

## License

This project is licensed under the **Business Source License 1.1** (BUSL-1.1) — see the [LICENSE](LICENSE) file for details.

The "Bharath Reports" name, logos, and brand assets are reserved by Sri Balaji Health Group / Rishi Kiran.

