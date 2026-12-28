import { createHash, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import cookie from '@fastify/cookie';
import { type AppConfig, RESERVED_SYNTHETIC_PHONE, originAllowed } from './config.js';
import { registerAdminRoutes } from './admin.js';
import { startFeedbackTriageWorker } from './triage.js';
import { logSecurityEvent, trackEvent } from './telemetry.js';
import { hashToken, hmacHex, newMemberCode, newOtp6, newToken, safeEqualHex } from './crypto.js';
import { withTx, type DbClient, type DbPool } from './db.js';
import { CaptureGateway, NullGateway, type OtpGateway } from './gateway.js';
import {
  decodeAndSniff, extractPdfText, HttpOcrGateway, looksMedical, OcrInputError, OcrUpstreamError,
  type OcrGateway, type OcrModelReply, parseModelReply,
} from './ocr.js';
import {
  DEFAULT_SUBSCRIPTION, resolveEntitlements, secondsUntilUtcMonthEnd, utcMonthKey,
  type Entitlements, type SubscriptionRecord,
} from './subscriptions.js';
import {
  familyLinkByCodeSchema, familyLinkPhoneSchema, familyLinkVerifySchema,
  ocrExtractSchema, otpRequestSchema, otpVerifySchema, personCreateSchema, reportCreateSchema,
  transferReportSchema,
} from './schemas.js';

export interface AppDeps {
  config: AppConfig;
  db: DbPool;
  gateway?: OtpGateway;
  ocrGateway?: OcrGateway;
}

const NO_STORE = 'private, no-store';
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const REMEMBERED_SESSION_TTL_MS = 30 * SESSION_TTL_MS;
const GOOGLE_FLOW_TTL_MS = 10 * 60 * 1000;
const GLOBAL_SEND_CAP = 200; // per hour, durable
const EXPORT_MAX_PEOPLE = 50;
const EXPORT_MAX_REPORTS = 200;
// OCR extract: one photo OR one PDF per call, JSON body (base64). The route
// bodyLimit must accommodate a decoded 10MiB PDF (~13.4MiB base64 + JSON);
// decoded image size is additionally capped at 4 MiB in src/ocr.ts.
const OCR_BODY_LIMIT = 15 * 1024 * 1024;
const OCR_USER_HOUR_MS = 60 * 60 * 1000;
const OCR_USER_HOUR_LIMIT = 30;
const OCR_IP_HOUR_MS = 60 * 60 * 1000;
const OCR_IP_HOUR_LIMIT = 60;
const OCR_USER_DAY_MS = 24 * 60 * 60 * 1000;
const OCR_USER_DAY_LIMIT = 150;
// In-process concurrency cap for expensive PDF text extraction. Photos (cheap)
// are not subject to this cap. Over cap -> 429 ocr_busy.
const OCR_MAX_CONCURRENT_PDF = 2;
let ocrConcurrentPdf = 0;
// OTP challenge intents: each verify path only accepts its own intent.
const INTENT_LOGIN = 'login';
const INTENT_FAMILY_LINK = 'family-link';

function err(code: string, message = 'Request failed') {
  return { error: { code, message } };
}

// Dev-only validation diagnostics (DEV_REQUEST_LOG=1): logs the RULE that
// failed (field path + message), never input values, bodies or secrets.
function logValidation(config: AppConfig, route: string, issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>) {
  if (!config.devRequestLog) return;
  console.log(`[val] ${route}: ${issues.map((i) => `${i.path.map(String).join('.')}:${i.message}`).join(' | ')}`);
}

function clientIp(req: FastifyRequest): string {
  // Use the framework-resolved request.ip only. Fastify trustProxy is
  // loopback-only, so req.ip is the direct peer address unless the peer is
  // loopback (i.e. our own nginx, which OVERWRITES X-Forwarded-For). Never
  // read X-Forwarded-For manually: that would let clients spoof the value
  // and bypass IP-scoped rate limits.
  return req.ip;
}

async function rateTake(db: { query(a: string, b?: any[]): Promise<{ rows: any[]; rowCount: number }> }, key: string, windowMs: number, limit: number): Promise<boolean> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - windowMs).toISOString();
  const result = await db.query(
    `INSERT INTO br.rate_buckets(key, window_start, count) VALUES ($1,$2,1)
     ON CONFLICT (key) DO UPDATE SET
       window_start=CASE WHEN rate_buckets.window_start < $3 THEN $2 ELSE rate_buckets.window_start END,
       count=CASE WHEN rate_buckets.window_start < $3 THEN 1 ELSE rate_buckets.count + 1 END
     WHERE rate_buckets.window_start < $3 OR rate_buckets.count < $4
     RETURNING count`, [key, now.toISOString(), cutoff, limit]);
  return result.rows.length === 1;
}

async function audit(db: { query(a: string, b?: any[]): Promise<unknown> }, userId: string | null, action: string, refType: string | null, refId: string | null) {
  await db.query('INSERT INTO br.audit_events(id, user_id, action, ref_type, ref_id) VALUES ($1,$2,$3,$4,$5)', [
    randomUUID(), userId, action, refType, refId,
  ]);
}

// Creates a user with a freshly generated unique memberCode. The column is
// unique, so an insert collision is retried with a fresh code (rare: 32^8
// space). Each attempt is wrapped in a SAVEPOINT so a collision rolls back only
// the insert, not the surrounding transaction. inviteId is null for
// family-link-created accounts (migration 002 makes users.invite_id nullable).
async function insertUser(db: DbClient, phoneHmac: string | null, inviteId: string | null, identity?: { type: 'google' | 'email'; hash: string }): Promise<{ id: string; memberCode: string; created: boolean }> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = randomUUID();
    const memberCode = newMemberCode();
    try {
      await db.query('SAVEPOINT br_new_user');
      const identityColumn = identity?.type === 'google' ? 'google_subject_hmac' : 'email_hmac';
      if (identity) {
        const inserted = await db.query(
          `INSERT INTO br.users(id, phone_hmac, invite_id, member_code, ${identityColumn})
           VALUES ($1,NULL,NULL,$2,$3) ON CONFLICT (${identityColumn}) DO NOTHING RETURNING id, member_code`,
          [id, memberCode, identity.hash],
        );
        if (inserted.rows.length > 0) {
          await db.query('RELEASE SAVEPOINT br_new_user');
          return { id: inserted.rows[0].id, memberCode: inserted.rows[0].member_code, created: true };
        }
        const existing = await db.query(`SELECT id, member_code FROM br.users WHERE ${identityColumn}=$1`, [identity.hash]);
        await db.query('RELEASE SAVEPOINT br_new_user');
        if (existing.rows.length === 0) continue;
        return { id: existing.rows[0].id, memberCode: existing.rows[0].member_code, created: false };
      }
      const inserted = await db.query('INSERT INTO br.users(id, phone_hmac, invite_id, member_code) VALUES ($1,$2,$3,$4) RETURNING id, member_code', [id, phoneHmac, inviteId, memberCode]);
      await db.query('RELEASE SAVEPOINT br_new_user');
      return { id: inserted.rows[0].id, memberCode: inserted.rows[0].member_code, created: true };
    } catch (e: any) {
      await db.query('ROLLBACK TO SAVEPOINT br_new_user').catch(() => {});
      if (String(e?.code) === '23505' || String(e?.message ?? '').includes('member_code')) continue;
      throw e;
    }
  }
  throw new Error('member_code allocation failed');
}

async function userMemberCode(db: DbClient, userId: string): Promise<string | null> {
  const rows = (await db.query('SELECT member_code FROM br.users WHERE id=$1', [userId])).rows;
  return rows.length > 0 ? rows[0].member_code : null;
}

async function userDisplayName(db: DbClient, userId: string): Promise<string | null> {
  const rows = (await db.query("SELECT display_name FROM br.persons WHERE owner_user_id=$1 AND relationship='self'", [userId])).rows;
  return rows.length > 0 ? rows[0].display_name : null;
}

// Number of slots consumed against the family entitlement: owner-managed
// non-self profiles PLUS linked user accounts together obey the per-owner
// familyMembers cap (the owner's own 'self' profile does not count).
async function familyEntitlementCount(db: DbClient, userId: string): Promise<number> {
  const ns = (await db.query("SELECT count(*)::int AS c FROM br.persons WHERE owner_user_id=$1 AND relationship<>'self'", [userId])).rows[0].c;
  const fl = (await db.query('SELECT count(*)::int AS c FROM br.family_links WHERE owner_user_id=$1', [userId])).rows[0].c;
  return ns + fl;
}

// Normalize an optional HH:mm value: undefined/empty -> NULL (no time).
function normTime(v: string | undefined): string | null {
  if (v === undefined || v === '') return null;
  return v;
}

// Resolve current subscription entitlements for a user. No subscription row yet
// (e.g. a freshly created account) resolves to the durable free defaults, so
// there is no per-user backfill step required at signup.
async function entitlementFor(db: DbClient, userId: string, nowMs = Date.now()): Promise<Entitlements> {
  const rows = (await db.query('SELECT plan, status, monthly_price_inr, period_end FROM br.subscriptions WHERE user_id=$1', [userId])).rows;
  let rec: SubscriptionRecord = DEFAULT_SUBSCRIPTION;
  if (rows.length > 0) {
    rec = {
      plan: rows[0].plan,
      status: rows[0].status,
      monthlyPriceInr: rows[0].monthly_price_inr,
      periodEnd: rows[0].period_end ? new Date(rows[0].period_end).toISOString() : null,
    };
  }
  return resolveEntitlements(rec, nowMs);
}

// Atomic monthly OCR reservation. A single INSERT..ON CONFLICT conditional
// update increments the durable counter only while below the limit, so concurrent
// extraction requests cannot overshoot. Returns the new count, or null when the
// month is exhausted (caller maps that to 429 ocr_monthly_limit).
async function reserveOcrMonthly(db: DbPool, userId: string, month: string, limit: number): Promise<number | null> {
  if (limit < 1) return null;
  return withTx(db, async (tx) => {
    const out = await tx.query(
      `INSERT INTO br.ocr_monthly_usage(user_id, month, count) VALUES ($1,$2,1)
       ON CONFLICT (user_id, month) DO UPDATE SET count = ocr_monthly_usage.count + 1
       WHERE ocr_monthly_usage.count < $3 RETURNING count`,
      [userId, month, limit],
    );
    return out.rows.length > 0 ? Number(out.rows[0].count) : null;
  });
}

export function cookieName(config: AppConfig): string {
  return config.isProduction ? '__Host-br_session' : 'br_session';
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config, db } = deps;
  const gateway: OtpGateway = deps.gateway ?? new NullGateway();
  // OCR upstream seam: tests inject a stub; production uses the real gateway.
  // A missing API key makes the endpoint 503 ocr_unavailable (never a silent
  // bypass or a key-less call).
  const ocrGateway: OcrGateway = deps.ocrGateway ?? new HttpOcrGateway({
    baseUrl: config.opencodeGoBaseUrl,
    apiKey: config.opencodeGoApiKey ?? '',
    model: config.opencodeGoModel,
  });
  const ocrAvailable = !!deps.ocrGateway || !!config.opencodeGoApiKey;
  const app = Fastify({ logger: false, bodyLimit: 32 * 1024, trustProxy: '127.0.0.1,::1' });
  await app.register(cookie);

  // Default OFF. Local-dev only: route + status for failed requests, never
  // bodies, queries, cookies, phones, tokens or clinical values.
  // DEV_REQUEST_LOG=1 enables it (never set in production templates).
  if (config.devRequestLog) {
    app.addHook('onResponse', async (req, reply) => {
      const status = reply.statusCode;
      if (status >= 400) {
        const path = (req.url || '').split('?')[0];
        console.log(`[reqlog] ${status} ${req.method} ${path}`);
      }
    });
  }

  // No default request/body logs. No-store on every API response.
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('Cache-Control', NO_STORE);
    if (config.isProduction) reply.header('Strict-Transport-Security', 'max-age=31536000');
    return payload;
  });

  // CSRF: unsafe methods require exact allowlisted Origin + JSON content type.
  app.addHook('preHandler', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    const origin = req.headers.origin;
    const isAdminRoute = (req.url || '').startsWith('/api/v1/admin/');
    if (!originAllowed(origin, config.appOrigin)) {
      if (isAdminRoute) await logSecurityEvent(db, config, req, 'csrf_rejected', 'critical', 'admin_origin');
      reply.code(401);
      return reply.send(err('unauthorized'));
    }
    const ct = (req.headers['content-type'] ?? '').split(';')[0].trim();
    if (ct !== 'application/json') {
      if (isAdminRoute) await logSecurityEvent(db, config, req, 'suspicious_request', 'warning', 'admin_content_type');
      reply.code(400);
      return reply.send(err('bad_request'));
    }
  });

  async function currentUser(req: FastifyRequest): Promise<{ id: string } | null> {
    const token = req.cookies[cookieName(config)];
    if (!token) return null;
    const rows = (await db.query('SELECT user_id, expires_at, revoked_at FROM br.sessions WHERE token_hash=$1', [hashToken(config.pepper, token)])).rows;
    if (rows.length === 0) return null;
    const s = rows[0];
    if (s.revoked_at || new Date(s.expires_at).getTime() < Date.now()) return null;
    return { id: s.user_id };
  }

  function setSession(reply: any, token: string, ttlMs = SESSION_TTL_MS) {
    reply.setCookie(cookieName(config), token, {
      path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProduction, maxAge: ttlMs / 1000,
    });
  }

  app.setErrorHandler((e: any, _req, reply) => {
    const status = typeof e?.statusCode === 'number' ? e.statusCode : 500;
    // Preserve contract statuses; redact details on 5xx.
    if ([400, 401, 404, 409, 429, 503].includes(status)) {
      reply.code(status).send(err(e?.code ?? 'request_failed', status === 500 ? 'Request failed' : 'Request failed'));
      return;
    }
    reply.code(500).send(err('internal'));
  });

  app.get('/api/v1/health', async (_req, reply) => reply.send({ status: 'ok' }));

  app.get('/api/v1/ready', async (_req, reply) => {
    try {
      const r = await db.query('SELECT version FROM br.schema_migrations WHERE version=$1', ['001_init']);
      if (r.rows.length === 0) return reply.code(503).send(err('unavailable'));
      return reply.send({ status: 'ok' });
    } catch {
      return reply.code(503).send(err('unavailable'));
    }
  });

  // Authorization code flow with browser-bound state and PKCE.
  const googleCookie = config.isProduction ? '__Host-br_google' : 'br_google';
  const googleEnabled = Boolean(config.googleClientId && config.googleClientSecret);
  const phoneEnabled = config.appMode === 'synthetic' && config.otpDriver === 'synthetic';
  const redirectUri = `${config.appOrigin}/api/v1/auth/google/callback`;
  const googleCookieOptions = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: config.isProduction };
  const emailEnabled = Boolean(config.brevoApiKey && config.authEmailFrom);
  app.get('/api/v1/auth/options', async () => ({ google: googleEnabled, email: emailEnabled, phone: phoneEnabled }));
  const emailRequest = z.object({ email: z.string().trim().email().max(254) }).strict();
  const emailVerify = z.object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).strict();
  app.post('/api/v1/auth/email/request', async (req, reply) => {
    if (!emailEnabled) return reply.code(503).send(err('email_unavailable'));
    const parsed = emailRequest.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const email = parsed.data.email.toLowerCase();
    const emailHash = hmacHex(config.pepper, 'email', email);
    const accepted = { accepted: true, challengeId: randomUUID() };
    const allowed = await withTx(db, async tx =>
      await rateTake(tx, `email:ip:${clientIp(req)}:h`, 3600_000, 20) &&
      await rateTake(tx, `email:address:${emailHash}:m`, 60_000, 1) &&
      await rateTake(tx, `email:address:${emailHash}:h`, 3600_000, 5) &&
      await rateTake(tx, 'email:global:d', 24 * 3600_000, 250));
    if (!allowed) {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'email_request');
      return reply.code(429).send(err('rate_limited'));
    }
    const code = newOtp6();
    await db.query('DELETE FROM br.email_challenges WHERE expires_at < now()');
    await db.query('INSERT INTO br.email_challenges(id,email_hmac,code_hash,expires_at) VALUES ($1,$2,$3,$4)',
      [accepted.challengeId, emailHash, hmacHex(config.pepper,'email-otp',`${accepted.challengeId}:${code}`), new Date(Date.now()+OTP_TTL_MS).toISOString()]);
    try {
      const sent = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { 'api-key': config.brevoApiKey!, 'content-type': 'application/json' },
        body: JSON.stringify({ sender: { name: 'Bharath Reports', email: config.authEmailFrom }, to: [{ email }],
          subject: 'Your Bharath Reports sign-in code', textContent: `Your sign-in code is ${code}. It expires in 5 minutes. If you did not request it, ignore this email.` }),
      });
      if (!sent.ok) throw new Error('email delivery failed');
    } catch {
      await db.query('DELETE FROM br.email_challenges WHERE id=$1', [accepted.challengeId]);
      return reply.code(503).send(err('email_unavailable'));
    }
    return reply.code(202).send(accepted);
  });
  app.post('/api/v1/auth/email/verify', async (req, reply) => {
    if (!emailEnabled) return reply.code(503).send(err('email_unavailable'));
    const parsed = emailVerify.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const { challengeId, code } = parsed.data;
    const result = await withTx(db, async tx => {
      if (!(await rateTake(tx, `email:verify:${clientIp(req)}:15m`, 15*60_000, 60))) return 'limited';
      const challenge = (await tx.query('SELECT * FROM br.email_challenges WHERE id=$1 FOR UPDATE', [challengeId])).rows[0];
      if (!challenge || challenge.consumed_at || challenge.attempts >= 5 || new Date(challenge.expires_at).getTime() < Date.now()) return null;
      if (!safeEqualHex(challenge.code_hash, hmacHex(config.pepper,'email-otp',`${challengeId}:${code}`))) {
        await tx.query('UPDATE br.email_challenges SET attempts=attempts+1 WHERE id=$1', [challengeId]);
        return null;
      }
      const { id, created } = await insertUser(tx, null, null, { type: 'email', hash: challenge.email_hmac });
      await tx.query('UPDATE br.email_challenges SET consumed_at=now() WHERE id=$1', [challengeId]);
      const token = newToken();
      await tx.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)',
        [randomUUID(), hashToken(config.pepper, token), id, new Date(Date.now() + SESSION_TTL_MS).toISOString()]);
      await audit(tx, id, 'auth.login', 'user', id);
      return { token, id, created };
    });
    if (result === 'limited') {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'email_verify');
      return reply.code(429).send(err('rate_limited'));
    }
    if (!result) {
      void logSecurityEvent(db, config, req, 'user_auth_failed', 'warning', 'email');
      return reply.code(401).send(err('unauthorized'));
    }
    if (result.created) await trackEvent(db, config, req, 'registration', { url: '/login', title: 'Sign in', reason: 'email' });
    await trackEvent(db, config, req, 'login', { url: '/login', title: 'Sign in', reason: 'email' });
    setSession(reply, result.token);
    return reply.send({ user: { id: result.id }, csrfProtected: true });
  });
  app.post('/api/v1/auth/google/start', async (req, reply) => {
    if (!googleEnabled) return reply.code(503).send(err('google_unavailable'));
    const parsed = z.object({ rememberMe: z.boolean().optional() }).strict().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const allowed = await withTx(db, tx => rateTake(tx, `google:ip:${clientIp(req)}:h`, 3600_000, 30));
    if (!allowed) {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'google_start');
      return reply.code(429).send(err('rate_limited'));
    }
    const verifier = newToken();
    // Bind the requested duration and flow issuance time to the browser's
    // PKCE verifier. The signed state prevents toggling rememberMe in the callback.
    const flow = `${verifier}.${parsed.data.rememberMe ? '1' : '0'}.${Date.now()}`;
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({ client_id: config.googleClientId!, redirect_uri: redirectUri,
      response_type: 'code', scope: 'openid email', state: hmacHex(config.pepper, 'google-state', flow),
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256' }).toString();
    reply.setCookie(googleCookie, flow, { ...googleCookieOptions, maxAge: GOOGLE_FLOW_TTL_MS / 1000 });
    return reply.send({ url: url.toString() });
  });
  app.get('/api/v1/auth/google/callback', async (req, reply) => {
    const { code, state } = req.query as { code?: unknown; state?: unknown };
    const flow = req.cookies[googleCookie];
    reply.clearCookie(googleCookie, googleCookieOptions);
    reply.header('Referrer-Policy', 'no-referrer');
    const failed = async () => {
      await logSecurityEvent(db, config, req, 'user_auth_failed', 'warning', 'google');
      return reply.redirect('/login?google=failed');
    };
    if (!googleEnabled || typeof code !== 'string' || code.length > 2048 || typeof state !== 'string' ||
        !flow || !safeEqualHex(state, hmacHex(config.pepper, 'google-state', flow))) return failed();
    const match = /^([a-f0-9]{64})\.([01])\.(\d{13})$/.exec(flow);
    if (!match) return failed();
    const [, verifier, rememberMe, issuedAt] = match;
    const age = Date.now() - Number(issuedAt);
    if (age < 0 || age >= GOOGLE_FLOW_TTL_MS) return failed();
    const sessionTtlMs = rememberMe === '1' ? REMEMBERED_SESSION_TTL_MS : SESSION_TTL_MS;
    try {
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({ code, client_id: config.googleClientId!, client_secret: config.googleClientSecret!,
          redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier }),
      });
      if (!tokenResponse.ok) return failed();
      const tokens = await tokenResponse.json() as { access_token?: string };
      if (!tokens.access_token) return failed();
      const infoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${tokens.access_token}` }, redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (!infoResponse.ok) return failed();
      const info = await infoResponse.json() as { sub?: unknown; email_verified?: unknown };
      if (typeof info.sub !== 'string' || !info.sub || info.sub.length > 255 || info.email_verified !== true) return failed();
      const subject = hmacHex(config.pepper, 'google-subject', info.sub);
      const result = await withTx(db, async tx => {
        const { id, created } = await insertUser(tx, null, null, { type: 'google', hash: subject });
        const token = newToken();
        await tx.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)',
          [randomUUID(), hashToken(config.pepper, token), id, new Date(Date.now() + sessionTtlMs).toISOString()]);
        await audit(tx, id, 'auth.login', 'user', id);
        return { token, created };
      });
      if (result.created) await trackEvent(db, config, req, 'registration', { url: '/login', title: 'Sign in', reason: 'google' });
      await trackEvent(db, config, req, 'login', { url: '/login', title: 'Sign in', reason: 'google' });
      setSession(reply, result.token, sessionTtlMs);
      return reply.redirect('/records');
    } catch { return failed(); }
  });
  app.get('/api/v1/onboarding', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const { rows } = await db.query('SELECT tour_completed_at FROM br.users WHERE id=$1', [u.id]);
    return reply.send({ completed: Boolean(rows[0]?.tour_completed_at) });
  });
  app.post('/api/v1/onboarding', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const { rows } = await db.query('UPDATE br.users SET tour_completed_at=now() WHERE id=$1 AND tour_completed_at IS NULL RETURNING id', [u.id]);
    if (rows.length > 0) await trackEvent(db, config, req, 'onboarding_completed', { url: '/records', title: 'Records' });
    return reply.code(204).send();
  });
  app.post('/api/v1/feedback', async (req, reply) => {
    const body = req.body as { page?: unknown; category?: unknown; message?: unknown } | null;
    if (!body || typeof body.page !== 'string' || !['home','login','profile','all','family','diabetes','hypertension','plan'].includes(body.page) ||
        typeof body.category !== 'string' || !['suggestion','problem','other'].includes(body.category) ||
        typeof body.message !== 'string' || !body.message.trim() || body.message.length > 1000) return reply.code(400).send(err('bad_request'));
    const allowed = await withTx(db, tx => rateTake(tx, `feedback:ip:${clientIp(req)}:h`, 3600_000, 10));
    if (!allowed) {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'feedback');
      return reply.code(429).send(err('rate_limited'));
    }
    const feedbackUser = await currentUser(req);
    await db.query('INSERT INTO br.product_feedback(id,page,category,message,user_id) VALUES ($1,$2,$3,$4,$5)',
      [randomUUID(), body.page, body.category, body.message.trim(), feedbackUser?.id ?? null]);
    await trackEvent(db, config, req, 'feedback_submitted', {
      url: body.page === 'home' ? '/' : body.page === 'login' ? '/login' : '/records',
      data: { page: body.page, category: body.category },
    });
    return reply.code(204).send();
  });

  // ---- OTP request: generic response, no existence oracle ----
  app.post('/api/v1/auth/otp/request', async (req, reply) => {
    const parsed = otpRequestSchema.safeParse(req.body);
    if (!parsed.success) { logValidation(config, 'otp/request', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    const { phone, inviteToken } = parsed.data;
    const ip = clientIp(req);
    const phoneHmac = hmacHex(config.pepper, 'phone', phone);
    const inviteHmac = hmacHex(config.pepper, 'invite', inviteToken);

    if (config.otpDriver === 'disabled' || config.appMode !== 'synthetic') {
      // Generic accept shape; nothing created. No enumeration.
      return reply.code(202).send({ accepted: true, challengeId: randomUUID() });
    }

    // Durable send-limit buckets are committed in their OWN transaction so
    // the attempt budget is consumed even if the later challenge creation
    // fails or rolls back (no free retries on error paths).
    const allowed = await withTx(db, async (tx) => {
      if (!(await rateTake(tx, `send:ip:${ip}:h`, 3600_000, 20))) return false;
      if (!(await rateTake(tx, 'send:global:h', 3600_000, GLOBAL_SEND_CAP))) return false;
      if (!(await rateTake(tx, `send:phone:${phoneHmac}:h`, 3600_000, 5))) return false;
      return true;
    }).catch(() => false);
    if (!allowed) {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'otp_request');
      return reply.code(202).send({ accepted: true, challengeId: randomUUID() });
    }

    const ok = await withTx(db, async (tx) => {
      // Bound table growth: expired challenges for this phone are pruned.
      await tx.query('DELETE FROM br.otp_challenges WHERE phone_hmac=$1 AND expires_at < now()', [phoneHmac]);
      const last = (await tx.query('SELECT last_sent_at FROM br.otp_challenges WHERE phone_hmac=$1 ORDER BY last_sent_at DESC LIMIT 1', [phoneHmac])).rows;
      if (last.length > 0 && Date.now() - new Date(last[0].last_sent_at).getTime() < RESEND_COOLDOWN_MS) return false;
      const inv = (await tx.query('SELECT id, consumed_at, consumed_by_user_id FROM br.invitations WHERE token_hmac=$1', [inviteHmac])).rows;
      if (inv.length === 0) return false;
      // Consumed invite: allow re-login only for the bound phone; else deny silently.
      if (inv[0].consumed_at) {
        const bound = (await tx.query('SELECT id FROM br.users WHERE id=$1 AND phone_hmac=$2', [inv[0].consumed_by_user_id, phoneHmac])).rows;
        if (bound.length === 0) return false;
      }
      let code: string;
      if (phone === RESERVED_SYNTHETIC_PHONE && config.syntheticFixedCode) {
        code = config.syntheticFixedCode;
      } else if (phone === RESERVED_SYNTHETIC_PHONE) {
        code = newOtp6();
      } else {
        // Test-mode synthetic gateway only supports the reserved phone; deny others generically.
        return false;
      }
      const id = randomUUID();
      await tx.query(
        'INSERT INTO br.otp_challenges(id, phone_hmac, invite_hmac, code_hash, expires_at) VALUES ($1,$2,$3,$4,$5)',
        [id, phoneHmac, inviteHmac, hmacHex(config.pepper, 'otp', `${id}:${code}`), new Date(Date.now() + OTP_TTL_MS).toISOString()],
      );
      if (gateway instanceof CaptureGateway) gateway.capture(id, code);
      await gateway.deliver(id).catch(() => {});
      (tx as any).__challengeId = id;
      return true;
    }).catch(() => false);

    if (!ok) return reply.code(202).send({ accepted: true, challengeId: randomUUID() });
    const row = (await db.query('SELECT id FROM br.otp_challenges WHERE phone_hmac=$1 ORDER BY created_at DESC LIMIT 1', [phoneHmac])).rows[0];
    return reply.code(202).send({ accepted: true, challengeId: row.id });
  });

  // ---- OTP verify: atomic consume, attempts persist on failure ----
  app.post('/api/v1/auth/otp/verify', async (req, reply) => {
    if (!phoneEnabled) return reply.code(401).send(err('unauthorized'));
    const parsed = otpVerifySchema.safeParse(req.body);
    if (!parsed.success) { logValidation(config, 'otp/verify', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    const { challengeId, code } = parsed.data;
    const generic = () => reply.code(401).send(err('unauthorized'));
    const ip = clientIp(req);

    const result = await withTx(db, async (tx) => {
      // Durable per-IP verify limit FIRST: challengeId is client-supplied, so
      // per-challenge limits alone cannot bound database load. The IP bucket
      // is written for every verify attempt (valid or not), committing even
      // when the request fails, so attackers cannot rotate challengeIds to
      // evade durable limits.
      if (!(await rateTake(tx, `verify:ip:${ip}:15m`, 15 * 60_000, 60))) return 'limited' as const;
      const ch = (await tx.query('SELECT * FROM br.otp_challenges WHERE id=$1 FOR UPDATE', [challengeId])).rows[0];
      if (!ch) return null;
      // Intent binding: an otp-login challenge must NOT be consumable by a
      // family-link verify and vice versa. This route only accepts login ones.
      if (ch.intent !== INTENT_LOGIN) return null;
      if (ch.consumed_at) return null;
      if (new Date(ch.expires_at).getTime() < Date.now()) return null;
      if (ch.attempts >= ch.max_attempts) return null;
      if (!(await rateTake(tx, `verify:challenge:${challengeId}:15m`, 15 * 60_000, 10))) return 'limited' as const;
      const expect = hmacHex(config.pepper, 'otp', `${challengeId}:${code}`);
      if (!safeEqualHex(expect, ch.code_hash)) {
        // Persist attempt count OUTSIDE any rollback of failure: commit increment.
        await tx.query('UPDATE br.otp_challenges SET attempts = attempts + 1 WHERE id=$1', [challengeId]);
        return null;
      }
      // Success: bind invite -> user atomically.
      const inv = (await tx.query('SELECT * FROM br.invitations WHERE token_hmac=$1 FOR UPDATE', [ch.invite_hmac])).rows[0];
      if (!inv) return null;
      let user = (await tx.query('SELECT * FROM br.users WHERE phone_hmac=$1 FOR UPDATE', [ch.phone_hmac])).rows[0];
      let isNewUser = false;
      if (!user) {
        if (inv.consumed_at) return null; // consumed invite must not create a second account
        const created = await insertUser(tx, ch.phone_hmac, inv.id);
        await tx.query('UPDATE br.invitations SET consumed_at=$1, consumed_by_user_id=$2 WHERE id=$3', [new Date().toISOString(), created.id, inv.id]);
        user = { id: created.id, member_code: created.memberCode };
        isNewUser = created.created;
      } else {
        if (inv.consumed_at && inv.consumed_by_user_id !== user.id) return null;
        if (!inv.consumed_at) {
          await tx.query('UPDATE br.invitations SET consumed_at=$1, consumed_by_user_id=$2 WHERE id=$3', [new Date().toISOString(), user.id, inv.id]);
        }
      }
      await tx.query('UPDATE br.otp_challenges SET consumed_at=$1 WHERE id=$2', [new Date().toISOString(), challengeId]);
      const token = newToken();
      await tx.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)', [
        randomUUID(), hashToken(config.pepper, token), user.id, new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      ]);
      await audit(tx, user.id, 'auth.login', 'user', user.id);
      return { userId: user.id, token, created: isNewUser };
    }).catch(() => null);

    if (result === 'limited') {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'otp_verify');
      return reply.code(429).send(err('rate_limited'));
    }
    if (!result) {
      void logSecurityEvent(db, config, req, 'user_auth_failed', 'warning', 'otp');
      return generic();
    }
    if (result.created) await trackEvent(db, config, req, 'registration', { url: '/login', title: 'Sign in', reason: 'otp' });
    await trackEvent(db, config, req, 'login', { url: '/login', title: 'Sign in', reason: 'otp' });
    setSession(reply, result.token);
    return reply.send({ user: { id: result.userId }, csrfProtected: true });
  });

  app.get('/api/v1/session', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const memberCode = await userMemberCode(db, u.id);
    return reply.send({ user: { id: u.id }, memberCode });
  });

  // ---- Subscription entitlements (durable, server-owned; no public paid upgrade) ----
  app.get('/api/v1/subscription', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const month = utcMonthKey();
    const usageRows = (await db.query('SELECT count FROM br.ocr_monthly_usage WHERE user_id=$1 AND month=$2', [u.id, month])).rows;
    const ocrThisMonth = usageRows.length > 0 ? Number(usageRows[0].count) : 0;
    const subRows = (await db.query('SELECT plan, status, monthly_price_inr, period_end FROM br.subscriptions WHERE user_id=$1', [u.id])).rows;
    let rec: SubscriptionRecord = DEFAULT_SUBSCRIPTION;
    if (subRows.length > 0) {
      rec = {
        plan: subRows[0].plan,
        status: subRows[0].status,
        monthlyPriceInr: subRows[0].monthly_price_inr,
        periodEnd: subRows[0].period_end ? new Date(subRows[0].period_end).toISOString() : null,
      };
    }
    const ent = resolveEntitlements(rec, Date.now());
    return reply.send({
      plan: ent.plan,
      status: ent.status,
      billingEnabled: false,
      monthlyPriceInr: config.subscriptionMonthlyPriceInr,
      periodEnd: rec.periodEnd,
      limits: { familyMembers: ent.familyMembers, ocrPerMonth: ent.ocrPerMonth },
      usage: { ocrThisMonth },
    });
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const token = req.cookies[cookieName(config)];
    if (token) {
      await db.query('UPDATE br.sessions SET revoked_at=$1 WHERE token_hash=$2', [new Date().toISOString(), hashToken(config.pepper, token)]);
    }
    reply.clearCookie(cookieName(config), { path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProduction });
    return reply.code(204).send();
  });

  // ---- People ----
  app.get('/api/v1/people', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const rows = (await db.query('SELECT id, display_name, date_of_birth, relationship, phone, created_at FROM br.persons WHERE owner_user_id=$1 ORDER BY created_at ASC LIMIT 50', [u.id])).rows;
    return reply.send({ people: rows.map(toPerson) });
  });

  app.post('/api/v1/people', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const parsed = personCreateSchema.safeParse(req.body);
    if (!parsed.success) { logValidation(config, 'people', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    const p = parsed.data;
    try {
      const out = await withTx(db, async (tx) => {
        // Serialize per-owner writes: managed non-self profiles and linked
        // accounts share the family entitlement limit, so the count check and
        // the insert must not race under concurrency.
        await tx.query('SELECT id FROM br.users WHERE id=$1 FOR UPDATE', [u.id]);
        if (p.relationship !== 'self') {
          const ent = await entitlementFor(tx, u.id);
          const count = await familyEntitlementCount(tx, u.id);
          if (count >= ent.familyMembers) return 'limit' as const;
        }
        const id = randomUUID();
        await tx.query('INSERT INTO br.persons(id, owner_user_id, display_name, date_of_birth, relationship, phone) VALUES ($1,$2,$3,$4,$5,$6)', [
          id, u.id, p.displayName, p.dateOfBirth ?? null, p.relationship, p.phone ?? null,
        ]);
        await tx.query('INSERT INTO br.consents(id, user_id, version) VALUES ($1,$2,$3) ON CONFLICT (user_id, version) DO NOTHING', [randomUUID(), u.id, 'pilot-v1']);
        await audit(tx, u.id, 'person.create', 'person', id);
        return (await tx.query('SELECT id, display_name, date_of_birth, relationship, phone, created_at FROM br.persons WHERE id=$1', [id])).rows[0];
      });
      if (out === 'limit') return reply.code(429).send(err('family_limit'));
      return reply.code(201).send({ person: toPerson(out) });
    } catch (e: any) {
      if (String(e?.message ?? '').includes('duplicate') || String(e?.code) === '23505') return reply.code(409).send(err('conflict'));
      throw e;
    }
  });

  async function ownedPerson(userId: string, personId: string) {
    const rows = (await db.query('SELECT id FROM br.persons WHERE id=$1 AND owner_user_id=$2', [personId, userId])).rows;
    return rows.length > 0;
  }

  // ---- Reports ----
  app.get('/api/v1/people/:personId/reports', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const personId = (req.params as any).personId;
    if (typeof personId !== 'string') return reply.code(400).send(err('bad_request'));
    if (!(await ownedPerson(u.id, personId))) return reply.code(404).send(err('not_found'));
    const reps = (await db.query('SELECT * FROM br.reports WHERE person_id=$1 ORDER BY report_date DESC, id DESC LIMIT 100', [personId])).rows;
    const out = [];
    for (const r of reps) {
      const res = (await db.query('SELECT test_name, value, unit, reference_range FROM br.results WHERE report_id=$1', [r.id])).rows;
      out.push(toReport(r, res));
    }
    return reply.send({ reports: out });
  });

  app.post('/api/v1/people/:personId/reports', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const personId = (req.params as any).personId;
    const parsed = reportCreateSchema.safeParse(req.body);
    if (!parsed.success || typeof personId !== 'string') {
      logValidation(config, 'report', parsed.error?.issues ?? []);
      await trackEvent(db, config, req, 'report_create_failed', { reason: 'validation', url: '/records', title: 'Records' });
      return reply.code(400).send(err('bad_request'));
    }
    if (!(await ownedPerson(u.id, personId))) {
      await trackEvent(db, config, req, 'report_create_failed', { reason: 'not_found', url: '/records', title: 'Records' });
      return reply.code(404).send(err('not_found'));
    }
    const b = parsed.data;
    let report;
    try {
      report = await withTx(db, async (tx) => {
        const rid = randomUUID();
        await tx.query('INSERT INTO br.reports(id, person_id, title, report_date, lab_name, notes, measurement_time) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
          rid, personId, b.title, b.reportDate, b.labName ?? null, b.notes ?? null, normTime(b.measurementTime),
        ]);
        for (const r of b.results) {
          await tx.query('INSERT INTO br.results(id, report_id, test_name, value, unit, reference_range) VALUES ($1,$2,$3,$4,$5,$6)', [
            randomUUID(), rid, r.testName, r.value, r.unit ?? null, r.referenceRange ?? null,
          ]);
        }
        await audit(tx, u.id, 'report.create', 'report', rid);
        return reportSnapshot(tx, rid);
      });
    } catch (e) {
      await trackEvent(db, config, req, 'report_create_failed', { reason: 'error', url: '/records', title: 'Records' });
      throw e;
    }
    await trackEvent(db, config, req, 'report_created', { url: '/records', title: 'Records' });
    return reply.code(201).send({ report });
  });

  app.delete('/api/v1/people/:personId/reports/:reportId', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const { personId, reportId } = req.params as any;
    if (typeof personId !== 'string' || typeof reportId !== 'string') return reply.code(400).send(err('bad_request'));
    if (!(await ownedPerson(u.id, personId))) return reply.code(404).send(err('not_found'));
    const done = await withTx(db, async (tx) => {
      const r = (await tx.query('SELECT id FROM br.reports WHERE id=$1 AND person_id=$2 FOR UPDATE', [reportId, personId])).rows;
      if (r.length === 0) return false;
      await tx.query('DELETE FROM br.results WHERE report_id=$1', [reportId]);
      await tx.query('DELETE FROM br.reports WHERE id=$1', [reportId]);
      await audit(tx, u.id, 'report.delete', 'report', reportId);
      return true;
    });
    if (!done) return reply.code(404).send(err('not_found'));
    await trackEvent(db, config, req, 'report_deleted', { url: '/records', title: 'Records' });
    return reply.code(204).send();
  });

  // Full replace of an existing report (same validation/caps as create).
  app.put('/api/v1/people/:personId/reports/:reportId', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const { personId, reportId } = req.params as any;
    const parsed = reportCreateSchema.safeParse(req.body);
    if (!parsed.success || typeof personId !== 'string' || typeof reportId !== 'string') { logValidation(config, 'report.put', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    if (!(await ownedPerson(u.id, personId))) return reply.code(404).send(err('not_found'));
    const b = parsed.data;
    const replaced = await withTx(db, async (tx) => {
      const exists = (await tx.query('SELECT id FROM br.reports WHERE id=$1 AND person_id=$2 FOR UPDATE', [reportId, personId])).rows;
      if (exists.length === 0) return null;
      await tx.query('DELETE FROM br.results WHERE report_id=$1', [reportId]);
      // Omitted measurementTime preserves the existing timed value; an explicit
      // empty string clears it; a value sets it.
      if (b.measurementTime === undefined) {
        await tx.query('UPDATE br.reports SET title=$1, report_date=$2, lab_name=$3, notes=$4 WHERE id=$5', [
          b.title, b.reportDate, b.labName ?? null, b.notes ?? null, reportId,
        ]);
      } else {
        await tx.query('UPDATE br.reports SET title=$1, report_date=$2, lab_name=$3, notes=$4, measurement_time=$5 WHERE id=$6', [
          b.title, b.reportDate, b.labName ?? null, b.notes ?? null, normTime(b.measurementTime), reportId,
        ]);
      }
      for (const r of b.results) {
        await tx.query('INSERT INTO br.results(id, report_id, test_name, value, unit, reference_range) VALUES ($1,$2,$3,$4,$5,$6)', [
          randomUUID(), reportId, r.testName, r.value, r.unit ?? null, r.referenceRange ?? null,
        ]);
      }
      await audit(tx, u.id, 'report_update', 'report', reportId);
      return reportSnapshot(tx, reportId);
    });
    if (!replaced) return reply.code(404).send(err('not_found'));
    return reply.send({ report: replaced });
  });

  // Transfer a report to another owner-managed profile. Both the source and
  // target profiles must be managed by the SAME signed-in owner (linked user
  // accounts are ineligible — their profiles carry a different owner). The
  // report row is locked so a concurrent update/delete cannot interleave and
  // lose results or leak the report into another owner.
  app.post('/api/v1/people/:personId/reports/:reportId/transfer', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const { personId, reportId } = req.params as any;
    const parsed = transferReportSchema.safeParse(req.body);
    if (!parsed.success || typeof personId !== 'string' || typeof reportId !== 'string') {
      logValidation(config, 'report.transfer', parsed.error?.issues ?? []);
      return reply.code(400).send(err('bad_request'));
    }
    const { targetPersonId } = parsed.data;
    const out = await withTx(db, async (tx) => {
      const rep = (await tx.query('SELECT id, person_id FROM br.reports WHERE id=$1 FOR UPDATE', [reportId])).rows[0];
      if (!rep || rep.person_id !== personId) return null;
      // Both profiles must be owned; moving back to self is also allowed.
      const src = (await tx.query('SELECT id FROM br.persons WHERE id=$1 AND owner_user_id=$2', [personId, u.id])).rows[0];
      const tgt = (await tx.query('SELECT id, relationship FROM br.persons WHERE id=$1 AND owner_user_id=$2', [targetPersonId, u.id])).rows[0];
      if (!src || !tgt) return null;
      if (targetPersonId === personId) return 'same' as const;
      // Move only person_id; title/date/labels/notes/results are untouched.
      // results live on br.results keyed by report_id, so nothing is recreated.
      await tx.query('UPDATE br.reports SET person_id=$1 WHERE id=$2', [targetPersonId, reportId]);
      await audit(tx, u.id, 'report.transfer', 'report', reportId);
      return reportSnapshot(tx, reportId);
    });
    if (out === 'same') return reply.code(409).send(err('conflict'));
    if (!out) return reply.code(404).send(err('not_found'));
    return reply.send({ report: out });
  });

  // ---- Export: bounded, explicit failure, JSON attachment ----
  app.get('/api/v1/export', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const snapshot=await withTx(db,async(tx)=>{
      await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const prows = (await tx.query('SELECT id, display_name, date_of_birth, relationship, phone, created_at FROM br.persons WHERE owner_user_id=$1 LIMIT 51', [u.id])).rows;
    if (prows.length > EXPORT_MAX_PEOPLE) return null;
    const people = prows.map(toPerson);
    const allReports: any[] = [];
    for (const p of prows) {
      const reps = (await tx.query('SELECT * FROM br.reports WHERE person_id=$1 ORDER BY report_date DESC, id DESC LIMIT 201', [p.id])).rows;
      for (const r of reps) {
        const res = (await tx.query('SELECT test_name, value, unit, reference_range FROM br.results WHERE report_id=$1', [r.id])).rows;
        allReports.push(toReport(r, res));
      }
      if (allReports.length > EXPORT_MAX_REPORTS) return null;
    }
      return {people,reports:allReports};
    });
    if(!snapshot)return reply.code(400).send(err('export_too_large'));
    await audit(db, u.id, 'export', null, null);
    await trackEvent(db, config, req, 'export_downloaded', { url: '/records', title: 'Records' });
    reply.header('Content-Disposition', 'attachment; filename="bharath-reports-export.json"');
    return reply.send({ schemaVersion: 1, exportedAt: new Date().toISOString(), people: snapshot.people, reports: snapshot.reports });
  });

  // ---- Family: linking alone exposes NO member health data (deferred). ----
  app.get('/api/v1/family', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const ent = await entitlementFor(db, u.id);
    // List ALL existing links: a downgraded account keeps existing links (only
    // NEW linking is blocked). limit always reflects current entitlements.
    const rows = (await db.query(
      'SELECT member_user_id, display_name, created_at FROM br.family_links WHERE owner_user_id=$1 ORDER BY created_at ASC LIMIT 60',
      [u.id],
    )).rows;
    const members = rows.map((r: any) => ({
      userId: r.member_user_id,
      displayName: r.display_name,
      linkedAt: new Date(r.created_at).toISOString(),
    }));
    return reply.send({ members, limit: ent.familyMembers });
  });

  // Link by share code: 201 member; unknown 404; self/dupe 409; limit 429.
  app.post('/api/v1/family/links/by-code', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const parsed = familyLinkByCodeSchema.safeParse(req.body);
    if (!parsed.success) { logValidation(config, 'family/by-code', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    const { code } = parsed.data;
    const member = (await db.query('SELECT id FROM br.users WHERE member_code=$1', [code])).rows;
    if (member.length === 0) return reply.code(404).send(err('not_found'));
    const memberUserId = member[0].id;
    if (memberUserId === u.id) return reply.code(409).send(err('conflict'));
    const out = await withTx(db, async (tx) => {
      // Serialize per-owner family writes so two concurrent linking requests
      // cannot both pass the limit check and exceed it (fixes the TOCTOU on
      // the link-count guard).
      await tx.query('SELECT id FROM br.users WHERE id=$1 FOR UPDATE', [u.id]);
      const existing = (await tx.query('SELECT 1 FROM br.family_links WHERE owner_user_id=$1 AND member_user_id=$2', [u.id, memberUserId])).rows;
      if (existing.length > 0) return 'duplicate' as const;
      const ent = await entitlementFor(tx, u.id);
      const count = await familyEntitlementCount(tx, u.id);
      if (count >= ent.familyMembers) return 'limit' as const;
      const disp = await userDisplayName(tx, memberUserId);
      await tx.query('INSERT INTO br.family_links(owner_user_id, member_user_id, display_name) VALUES ($1,$2,$3)', [u.id, memberUserId, disp]);
      await audit(tx, u.id, 'family_link.create', 'user', memberUserId);
      return { userId: memberUserId, displayName: disp, linkedAt: new Date().toISOString() };
    });
    if (out === 'duplicate') return reply.code(409).send(err('conflict'));
    if (out === 'limit') return reply.code(429).send(err('family_limit'));
    await trackEvent(db, config, req, 'family_link_created', { url: '/records', title: 'Records', reason: 'code' });
    return reply.code(201).send({ member: out });
  });

  // Request a family-link OTP for a phone. Generic 202 shape; challenge is
  // bound to the family-link intent and to this owner. Reuses the OTP send
  // rate buckets/budgets/cooldown.
  app.post('/api/v1/family/links/phone', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const parsed = familyLinkPhoneSchema.safeParse(req.body);
    if (!parsed.success) { logValidation(config, 'family/phone', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    const { phone } = parsed.data;
    const ip = clientIp(req);
    const phoneHmac = hmacHex(config.pepper, 'phone', phone);

    const allowed = await withTx(db, async (tx) => {
      if (!(await rateTake(tx, `send:ip:${ip}:h`, 3600_000, 20))) return false;
      if (!(await rateTake(tx, 'send:global:h', 3600_000, GLOBAL_SEND_CAP))) return false;
      if (!(await rateTake(tx, `send:phone:${phoneHmac}:h`, 3600_000, 5))) return false;
      return true;
    }).catch(() => false);
    if (!allowed) return reply.code(202).send({ accepted: true, challengeId: randomUUID() });

    const ok = await withTx(db, async (tx) => {
      await tx.query('DELETE FROM br.otp_challenges WHERE phone_hmac=$1 AND expires_at < now()', [phoneHmac]);
      const last = (await tx.query('SELECT last_sent_at FROM br.otp_challenges WHERE phone_hmac=$1 ORDER BY last_sent_at DESC LIMIT 1', [phoneHmac])).rows;
      if (last.length > 0 && Date.now() - new Date(last[0].last_sent_at).getTime() < RESEND_COOLDOWN_MS) return false;
      let code: string;
      if (phone === RESERVED_SYNTHETIC_PHONE && config.syntheticFixedCode) code = config.syntheticFixedCode;
      else if (phone === RESERVED_SYNTHETIC_PHONE) code = newOtp6();
      else return false; // synthetic gateway only supports the reserved phone
      const id = randomUUID();
      await tx.query(
        'INSERT INTO br.otp_challenges(id, phone_hmac, invite_hmac, code_hash, expires_at, intent, owner_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [id, phoneHmac, '', hmacHex(config.pepper, 'otp', `${id}:${code}`), new Date(Date.now() + OTP_TTL_MS).toISOString(), INTENT_FAMILY_LINK, u.id],
      );
      if (gateway instanceof CaptureGateway) gateway.capture(id, code);
      await gateway.deliver(id).catch(() => {});
      return true;
    }).catch(() => false);

    if (!ok) return reply.code(202).send({ accepted: true, challengeId: randomUUID() });
    const row = (await db.query('SELECT id FROM br.otp_challenges WHERE phone_hmac=$1 ORDER BY created_at DESC LIMIT 1', [phoneHmac])).rows[0];
    return reply.code(202).send({ accepted: true, challengeId: row.id });
  });

  // Verify a family-link challenge: find-or-create the member user for that
  // phone (no profile created yet) and link it to the owner.
  app.post('/api/v1/family/links/verify', async (req, reply) => {
    if (!phoneEnabled) return reply.code(503).send(err('otp_unavailable'));
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const parsed = familyLinkVerifySchema.safeParse(req.body);
    if (!parsed.success) { logValidation(config, 'family/verify', parsed.error?.issues ?? []); return reply.code(400).send(err('bad_request')); }
    const { challengeId, code, displayName } = parsed.data;
    const ip = clientIp(req);
    // Bad/expired/consumed code: distinct code so clients don't mistake a
    // wrong OTP for a session expiry (real session 401s stay 'unauthorized').
    const generic = () => reply.code(401).send(err('otp_invalid'));

    const result = await withTx(db, async (tx) => {
      if (!(await rateTake(tx, `verify:ip:${ip}:15m`, 15 * 60_000, 60))) return 'limited' as const;
      const ch = (await tx.query('SELECT * FROM br.otp_challenges WHERE id=$1 FOR UPDATE', [challengeId])).rows[0];
      if (!ch) return null;
      // Intent binding: only family-link challenges are consumable here.
      if (ch.intent !== INTENT_FAMILY_LINK) return null;
      if (ch.owner_user_id !== u.id) return null;
      if (ch.consumed_at) return null;
      if (new Date(ch.expires_at).getTime() < Date.now()) return null;
      if (ch.attempts >= ch.max_attempts) return null;
      if (!(await rateTake(tx, `verify:challenge:${challengeId}:15m`, 15 * 60_000, 10))) return 'limited' as const;
      const expect = hmacHex(config.pepper, 'otp', `${challengeId}:${code}`);
      if (!safeEqualHex(expect, ch.code_hash)) {
        await tx.query('UPDATE br.otp_challenges SET attempts = attempts + 1 WHERE id=$1', [challengeId]);
        return null;
      }
      // Existing or new member user (new user has no profile yet).
      let member = (await tx.query('SELECT * FROM br.users WHERE phone_hmac=$1 FOR UPDATE', [ch.phone_hmac])).rows[0];
      let isNewMember = false;
      if (!member) {
        const created = await insertUser(tx, ch.phone_hmac, null);
        member = { id: created.id };
        isNewMember = created.created;
      }
      if (member.id === u.id) return 'self' as const;
      // Serialize per-owner family writes (same fix as by-code) so the limit
      // check+counter cannot race under concurrency.
      await tx.query('SELECT id FROM br.users WHERE id=$1 FOR UPDATE', [u.id]);
      const existing = (await tx.query('SELECT 1 FROM br.family_links WHERE owner_user_id=$1 AND member_user_id=$2', [u.id, member.id])).rows;
      if (existing.length > 0) return 'duplicate' as const;
      const ent = await entitlementFor(tx, u.id);
      const count = await familyEntitlementCount(tx, u.id);
      if (count >= ent.familyMembers) return 'limit' as const;
      await tx.query('INSERT INTO br.family_links(owner_user_id, member_user_id, display_name) VALUES ($1,$2,$3)', [u.id, member.id, displayName]);
      await tx.query('UPDATE br.otp_challenges SET consumed_at=$1 WHERE id=$2', [new Date().toISOString(), challengeId]);
      await audit(tx, u.id, 'family_link.create', 'user', member.id);
      return { userId: member.id, displayName, linkedAt: new Date().toISOString(), created: isNewMember };
    }).catch(() => null);

    if (result === 'limited') {
      void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'family_verify');
      return reply.code(429).send(err('rate_limited'));
    }
    if (result === 'self' || result === 'duplicate') return reply.code(409).send(err('conflict'));
    if (result === 'limit') return reply.code(429).send(err('family_limit'));
    if (!result) {
      void logSecurityEvent(db, config, req, 'user_auth_failed', 'warning', 'family_verify');
      return generic();
    }
    if (result.created) await trackEvent(db, config, req, 'registration', { url: '/records', title: 'Records', reason: 'family' });
    await trackEvent(db, config, req, 'family_link_created', { url: '/records', title: 'Records', reason: 'phone' });
    return reply.code(201).send({ member: result });
  });

  // Unlink only; the member's account and data are never touched.
  app.delete('/api/v1/family/links/:memberUserId', async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const { memberUserId } = req.params as any;
    if (typeof memberUserId !== 'string') return reply.code(400).send(err('bad_request'));
    const done = await withTx(db, async (tx) => {
      const existing = (await tx.query('SELECT 1 FROM br.family_links WHERE owner_user_id=$1 AND member_user_id=$2', [u.id, memberUserId])).rows;
      if (existing.length === 0) return false;
      await tx.query('DELETE FROM br.family_links WHERE owner_user_id=$1 AND member_user_id=$2', [u.id, memberUserId]);
      await audit(tx, u.id, 'family_link.delete', 'user', memberUserId);
      return true;
    });
    if (!done) return reply.code(404).send(err('not_found'));
    await trackEvent(db, config, req, 'family_link_removed', { url: '/records', title: 'Records' });
    return reply.code(204).send();
  });

  // ---- OCR photo extraction: memory-only, structured fields out ----
  // Contract: the photo is decoded and sniffed in memory, sent to the GLM
  // model, and DISCARDED when the reply is sent. Never written to disk or the
  // database, and never logged. The client saves returned fields through the
  // existing report endpoints.
  app.post('/api/v1/ocr/extract', { bodyLimit: OCR_BODY_LIMIT }, async (req, reply) => {
    const u = await currentUser(req);
    if (!u) return reply.code(401).send(err('unauthorized'));
    const ip = clientIp(req);

    // Durable buckets via existing rateTake: per-user hour, per-IP hour,
    // per-user day. Budget is consumed even if a later step fails.
    const limits: ReadonlyArray<{ key: string; windowMs: number; limit: number }> = [
      { key: `ocr:u:${u.id}:h`, windowMs: OCR_USER_HOUR_MS, limit: OCR_USER_HOUR_LIMIT },
      { key: `ocr:ip:${ip}:h`, windowMs: OCR_IP_HOUR_MS, limit: OCR_IP_HOUR_LIMIT },
      { key: `ocr:u:${u.id}:d`, windowMs: OCR_USER_DAY_MS, limit: OCR_USER_DAY_LIMIT },
    ];
    for (const l of limits) {
      if (!(await rateTake(db, l.key, l.windowMs, l.limit))) {
        void logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'ocr_extract');
        await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'rate_limited', url: '/records', title: 'Records' });
        reply.header('Retry-After', String(await ocrRetryAfter(db, l.key, l.windowMs)));
        return reply.code(429).send(err('rate_limited'));
      }
    }

    const parsed = ocrExtractSchema.safeParse(req.body);
    if (!parsed.success) {
      logValidation(config, 'ocr/extract', parsed.error?.issues ?? []);
      await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'validation', url: '/records', title: 'Records' });
      return reply.code(400).send(err('bad_request'));
    }
    const { imageBase64, mimeType } = parsed.data;

    // Concurrency cap for expensive PDF text extraction (cheap photos are not
    // subject to it). Checked before quota so a busy slot is never charged for
    // work it cannot do. The permit is released in the finally below.
    const isPdf = mimeType === 'application/pdf';
    if (!ocrAvailable || (!isPdf && config.opencodeGoModel === 'deepseek-v4-flash')) {
      await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'unavailable', url: '/records', title: 'Records' });
      return reply.code(503).send(err('ocr_unavailable'));
    }
    // PDF concurrency permit applies to PDFs only (cheap photos are not
    // subject to it), as documented above.
    if (isPdf) {
      if (ocrConcurrentPdf >= OCR_MAX_CONCURRENT_PDF) {
        await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'busy', url: '/records', title: 'Records' });
        reply.header('Retry-After', '10');
        return reply.code(429).send(err('ocr_busy'));
      }
      ocrConcurrentPdf++;
    }

    // Monthly quota is reserved only AFTER input validation (decode + PDF
    // parse/medical gate) succeeds, immediately before the model call — so
    // malformed/too-small/rejected files never burn quota. The reservation
    // itself stays atomic; exhausted -> false.
    const reserveQuota = async (): Promise<boolean> => {
      const ent = await entitlementFor(db, u.id);
      const reserved = await reserveOcrMonthly(db, u.id, utcMonthKey(), ent.ocrPerMonth);
      if (reserved === null) {
        await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'quota', url: '/records', title: 'Records' });
        reply.header('Retry-After', String(secondsUntilUtcMonthEnd()));
        return false;
      }
      return true;
    };

    try {

      let decoded;
      try {
        decoded = decodeAndSniff(mimeType, imageBase64);
      } catch (e) {
        if (e instanceof OcrInputError) {
          await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'input', url: '/records', title: 'Records' });
          return reply.code(e.status).send(err(e.code));
        }
        throw e;
      }

      let modelContent: string;
      if (decoded.mimeType === 'application/pdf') {
        // PDF path: extract text in memory (pdf-parse), apply the medical
        // heuristic FIRST so non-medical documents never reach the model.
        // Page-count / empty-text / too-long bounds are enforced inside
        // extractPdfText and surface as 422 pdf_no_text / pdf_too_long, so a
        // scanned PDF is never mislabeled as a non-medical document.
        let pdfText: string;
        try {
          pdfText = await extractPdfText(decoded.bytes);
        } catch (e) {
          if (e instanceof OcrInputError) {
            await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'input', url: '/records', title: 'Records' });
            return reply.code(e.status).send(err(e.code));
          }
          if (e instanceof OcrUpstreamError) {
            await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'upstream', url: '/records', title: 'Records' });
            console.log(`[ocr] upstream ${e.code}`);
            return reply.code(502).send(err('ocr_upstream'));
          }
          throw e;
        }
        if (!looksMedical(pdfText)) {
          await audit(db, u.id, 'ocr_extract', 'ocr', null);
          await trackEvent(db, config, req, 'ocr_extract_success', { reason: 'rejected', url: '/records', title: 'Records' });
          reply.header('X-Ocr-Image-Storage', 'none');
          reply.header('X-Ocr-File-Storage', 'none');
          return reply.send({ report: null, rejected: true });
        }
        if (!(await reserveQuota())) return reply.code(429).send(err('ocr_monthly_limit'));
        try {
          modelContent = await ocrGateway.extract({ mimeType: decoded.mimeType, text: pdfText });
        } catch (e) {
          if (e instanceof OcrUpstreamError) {
            await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'upstream', url: '/records', title: 'Records' });
            console.log(`[ocr] upstream ${e.code}`);
            return reply.code(502).send(err('ocr_upstream'));
          }
          throw e;
        }
      } else {
        if (!(await reserveQuota())) return reply.code(429).send(err('ocr_monthly_limit'));
        try {
          modelContent = await ocrGateway.extract({ mimeType: decoded.mimeType, dataUrl: decoded.dataUrl });
        } catch (e) {
          if (e instanceof OcrUpstreamError) {
            await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'upstream', url: '/records', title: 'Records' });
            console.log(`[ocr] upstream ${e.code}`);
            return reply.code(502).send(err('ocr_upstream'));
          }
          throw e;
        }
      }

      let outcome: OcrModelReply;
      try {
        outcome = parseModelReply(modelContent);
      } catch (e) {
        if (e instanceof OcrUpstreamError) {
          await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'upstream', url: '/records', title: 'Records' });
          console.log(`[ocr] upstream ${e.code}`);
          return reply.code(502).send(err('ocr_upstream'));
        }
        throw e;
      }

      // Audit the action only; no payload, no clinical values.
      await audit(db, u.id, 'ocr_extract', 'ocr', null);

      // Files/photos are processed in memory and discarded; the headers make the
      // no-storage guarantee machine-readable for clients. X-Ocr-File-Storage is
      // the newer name; X-Ocr-Image-Storage is kept for backward compatibility.
      reply.header('X-Ocr-Image-Storage', 'none');
      reply.header('X-Ocr-File-Storage', 'none');
      await trackEvent(db, config, req, 'ocr_extract_success', { reason: outcome.type === 'reject' ? 'rejected' : 'accepted', url: '/records', title: 'Records' });
      if (outcome.type === 'reject') {
        return reply.send({ report: null, rejected: true });
      }
      return reply.send({ report: outcome.report, rejected: false });
    } catch (e) {
      await trackEvent(db, config, req, 'ocr_extract_failed', { reason: 'error', url: '/records', title: 'Records' });
      throw e;
    } finally {
      if (isPdf) ocrConcurrentPdf = Math.max(0, ocrConcurrentPdf - 1);
    }
  });

  await registerAdminRoutes(app, { config, db });
  startFeedbackTriageWorker(db, config);
  return app;
}

async function ocrRetryAfter(db: { query(a: string, b?: any[]): Promise<{ rows: any[] }> }, key: string, windowMs: number): Promise<number> {
  const rows = (await db.query('SELECT window_start FROM br.rate_buckets WHERE key=$1', [key])).rows;
  if (rows.length === 0) return 1;
  const msLeft = new Date(rows[0].window_start).getTime() + windowMs - Date.now();
  return Math.max(1, Math.ceil(msLeft / 1000));
}

function toPerson(r: any) {
  return { id: r.id, displayName: r.display_name, dateOfBirth: r.date_of_birth, relationship: r.relationship, phone: r.phone ?? null, createdAt: new Date(r.created_at).toISOString() };
}

function toReport(r: any, res: any[]) {
  return {
    id: r.id, personId: r.person_id, title: r.title, reportDate: r.report_date,
    measurementTime: r.measurement_time ?? null,
    labName: r.lab_name, notes: r.notes,
    results: res.map((x) => ({
      testName: x.test_name, value: x.value,
      ...(x.unit !== null ? { unit: x.unit } : {}),
      ...(x.reference_range !== null ? { referenceRange: x.reference_range } : {}),
    })),
    createdAt: new Date(r.created_at).toISOString(),
  };
}

async function reportSnapshot(tx: {query(text:string,params?:any[]):Promise<{rows:any[]}>},id:string) {
 const row=(await tx.query('SELECT * FROM br.reports WHERE id=$1',[id])).rows[0];
 const results=(await tx.query('SELECT test_name,value,unit,reference_range FROM br.results WHERE report_id=$1',[id])).rows;
 return toReport(row,results);
}
