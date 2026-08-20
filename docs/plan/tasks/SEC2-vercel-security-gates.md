# SEC2 — Adapt threat model and launch gates from Cloudflare to Vercel

You are an independent reviewer in `agent/security-gates-vercel`, based on the prior SEC1 documents. Parent orchestrator: GPT-5.6 Sol. Do not touch app code, deploy, log in, use secrets, change DNS, or modify paths outside this worktree.

## Superseding architecture
- Wix remains registrar + authoritative DNS; apex/`www` stay on VPS landing.
- `app.bharathreports.com` uses Vercel (standard Next.js), connected to private GitHub.
- Vercel Functions are configured in Mumbai `bom1`, close to Supabase Pro Mumbai `ap-south-1`.
- Cloudflare DNS/Workers Paid is deferred. Cloudflare Turnstile could still be used independently, but CAPTCHA should be described provider-neutrally (Supabase-supported Turnstile or hCaptcha).
- Supabase Auth/Postgres/RLS remains. Runtime uses publishable/anon key + user JWT; service role stays out of browser and Vercel runtime under this architecture.
- Wix will receive the exact `app` record Vercel shows; never guess DNS.

Revise `docs/security/THREAT-MODEL.md` and `docs/production/LAUNCH-GATES.md` accordingly.

Required corrections and additions:
1. Replace Cloudflare Worker/CDN/log/cache/rollback/admin references with Vercel CDN/Functions/logs/deployments/instant rollback and Wix DNS where relevant.
2. Add Vercel-specific threats: preview deployment exposure, production/preview env-variable cross-contamination, untrusted PR builds/exfiltration, GitHub integration compromise, default Function region `iad1` if `bom1` is not enforced, Vercel logs/analytics containing PII, usage-cost abuse, and rollback/schema mismatch.
3. Gate Vercel Pro for commercial production because official Hobby terms are non-commercial; require spend alerts/hard limit, 2FA, protected `main`, preview protection, and production deploy provenance.
4. Require preview deployments to use a separate synthetic-only Supabase dev project and never production secrets/data. No production service-role key should exist in Vercel at all.
5. Correct Supabase authorization language to JWT + `auth.uid()` RLS; remove stale `SET LOCAL app.user_id` assumptions. Avoid claiming we control how Supabase stores/hashes OTP codes or exact retry TTL unless confirmed configuration is evidence.
6. Replace named B2/pg_dump assumptions with: Supabase managed backups plus a documented named runner for any encrypted logical backup; restore evidence remains mandatory. Do not claim Vercel can run pg_dump or that a storage provider is India-only.
7. Keep no-store requirements for authenticated HTML, RSC, Server Actions, route handlers/API and exports; test Vercel CDN headers (`x-vercel-cache`, `Cache-Control`) without placing PII in URLs.
8. Preserve staged gates: infrastructure with synthetic data, invited real-data pilot, public. Keep DLT/MSG91, adult/minor authorization, two-user RLS denial, step-up auth, consent/legal, restore, kill switches, incident response and external review.
9. Explicitly note Vercel/Supabase/vendor processing means a Mumbai function+DB is not a blanket India-residency guarantee; require DPA/privacy review.
10. Keep documents practical and concise. Commit the revisions as a new conventional commit on `agent/security-gates-vercel` (do not rewrite SEC1 history).

## Verified contract finding

Vercel DPA Schedule 1 section 6 currently says customers are prohibited from including sensitive data or special categories of data in Customer Data. Treat medical records as prohibited from the Vercel processing plane absent explicit written contractual approval. Canonical mitigation: public/static Next pages plus a client-rendered authenticated shell on Vercel; browser talks directly to Supabase under RLS; privileged medical operations are Supabase-side; no medical SSR, Server Actions, Vercel API payloads, logs, or analytics. Add a binary architecture test/gate and require counsel/vendor confirmation before real data. Vercel Pro and `bom1` do not waive the restriction.

At end report commit hash, top no-go gates, material changes, and unresolved architecture/legal risks.