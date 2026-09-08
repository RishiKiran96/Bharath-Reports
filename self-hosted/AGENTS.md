# Bharath Reports — self-hosted implementation

Read `docs/self-hosting/PLAN.md`, `docs/self-hosting/API-CONTRACT.md` and `docs/self-hosting/WAVE-8.md` first. WAVE-8 is the latest founder-authorized scope and explains this writable continuation. Astra leads architecture/review; execution workers use OpenCode Go DeepSeek V4 Flash, GLM 5.3 Flash, Muse Spark 1.3 Contributor. Keep bounded briefs and visible `.agent-runs` status/reports; no recursive delegation or automatic deployment.

## Binding direction
- Branch `feat/self-hosted-vps` starts from `7699a0a`. Reference `C:/Users/risky/Documents/Project Blue Arrow` is DIRTY and read-only: never reset, overwrite, stage, or clean it.
- Single `bharathreports` VPS: Nginx -> Next.js web + dedicated Fastify API -> private PostgreSQL. No Vercel, hosted Supabase, self-hosted Supabase, or active Cloudflare/Vinext runtime.
- Synthetic data ONLY. Implementation completion is not pilot approval. SMS/provider integration, dependent consent/access, deletion, recovery, off-host backup/restore and legal/operational gates must pass before real data.
- All object authorization in API; no browser DB clients, local/session storage of records/tokens, service worker, analytics or PHI logs. Cookie sessions + strict Origin CSRF checks + durable OTP limits, never production synthetic bypass.

## Safety / ownership
- No worker SSH/server operations. Lead uses registered SSH alias and read-only gate first; host-key mismatch stops work. SSH was unreachable on 2026-09-06; all proposed ports/capacity are unverified.
- Explicit founder confirmation for destructive operations, restart/stop of production, firewall/SSH changes, packages removal or reboot. No credentials in commands/logs/commits.
- Workers edit assigned paths only. Backend `api/**`, frontend root package/config/app/lib-api/tests-self-hosted, operations `ops/self-hosted/**`; lead owns shared contracts/integration.
- Audit reports are hypotheses until verified. Run actual tests; distinguish skipped/in-memory/embedded-PG checks from live PostgreSQL and browser/server E2E. No fake green gates.
- Preserve existing brand, landing content and upstream notices. Historical dirs/scripts are not active runtime and must not be deployed.
