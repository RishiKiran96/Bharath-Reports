# Bharath Reports

Bharath Reports is a private place to organize family health records, review lab report results, and track blood sugar and blood pressure over time. The application is in an early pilot. Use synthetic data until the real-data launch gates have been completed.

Live site: [bharathreports.com](https://bharathreports.com).

## Production source

GitHub `main` is the canonical application source. The production web app and API are in [`self-hosted/`](self-hosted/). The root Next.js app and Supabase files are historical reference.

- `self-hosted/app/` — Next.js website, account, records and Control Centre.
- `self-hosted/api/` — Fastify API, PostgreSQL migrations, authentication and feedback triage.
- `self-hosted/components/` and `self-hosted/lib/` — UI, typed API client and English, Telugu and Kannada translations.
- `compose.yaml`, `Dockerfile`, `Dockerfile.guard`, `network-guard.sh`, `bootstrap.cjs` — production deployment configuration and database bootstrap. Environment values and secrets are supplied by the operator separately.

## Development and checks

Use Node.js 22.13 or newer. The self-hosted environment example contains placeholders only. See [self-hosted documentation](self-hosted/docs/self-hosting/) for architecture and test setup. The API tests run from `self-hosted/api`.

The command block starts at the repository root, and the later `cd api` is relative to `self-hosted/`. Check your current working directory before running the commands, and change to the repository root first if needed.

```bash
cd self-hosted
npm ci
npm test
npm run lint
npm run typecheck
npm run build
cd api
npm ci
npm test
npm run typecheck
npm run build
```

## Deployment

The production application runs in Docker Compose with a private PostgreSQL database. Kattappa clones `main` for issue resolution, opens pull requests, and deploys an approved merged application revision. Changes to deployment configuration require operator review and synchronization as part of a release. Production credentials and medical data must remain outside Git.

## License

Bharath Reports uses an **open-core licensing model**. Privacy verification tools use Apache-2.0, selected data collection and processing libraries use AGPL-3.0-only with a commercial alternative, and the remaining project-owned source uses the [Bharath Reports Source-Available License](LICENSE). See the [licensing scope and terms](LICENSING.md), [privacy commitments](PRIVACY.md) and [contributor agreement](CLA.md).
