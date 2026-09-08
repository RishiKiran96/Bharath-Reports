import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { loadConfig, RESERVED_SYNTHETIC_PHONE } from '../src/config.js';
import { hashToken, hmacHex } from '../src/crypto.js';
import { createPglitePool, type DbPool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { CaptureGateway } from '../src/gateway.js';
import {
  DEFAULT_SUBSCRIPTION, FREE_FAMILY_MEMBERS, FREE_OCR_PER_MONTH,
  PLUS_FAMILY_MEMBERS, PLUS_OCR_PER_MONTH, resolveEntitlements, utcMonthKey,
  type SubscriptionRecord,
} from '../src/subscriptions.js';
import { type OcrExtractRequest, type OcrGateway } from '../src/ocr.js';

const ORIGIN = 'http://127.0.0.1:3101';
const PEPPER = 'test-pepper-abcdefghijklmnopqrstuvwxyz123456';

function testEnv(over: Record<string, string | undefined> = {}) {
  const base: Record<string, string> = {
    DATABASE_URL: 'pglite://test', APP_ORIGIN: ORIGIN, APP_MODE: 'synthetic',
    OTP_DRIVER: 'synthetic', NODE_ENV: 'test', SESSION_PEPPER: PEPPER,
    SYNTHETIC_FIXED_CODE: '424242',
  };
  for (const k of Object.keys(over)) {
    if (over[k] === undefined) delete base[k];
    else base[k] = over[k] as string;
  }
  return base as any;
}

class FakeOcrGateway implements OcrGateway {
  reply = '';
  calls: OcrExtractRequest[] = [];
  async extract(req: OcrExtractRequest): Promise<string> {
    this.calls.push(req);
    return this.reply;
  }
}

const resources: { app: any; db: DbPool }[] = [];
function registerDb(db: DbPool) {
  const entry = { app: null as any, db };
  resources.push(entry);
  return entry;
}

afterEach(async () => {
  const errors: unknown[] = [];
  for (const r of resources.splice(0).reverse()) {
    try { if (r.app) await r.app.close(); } catch (error) { errors.push(error); }
    try { await r.db.end(); } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, 'Test resource cleanup failed');
});

async function setup(over: Record<string, string | undefined> = {}) {
  const entry = registerDb(await createPglitePool());
  const db = entry.db;
  for (const v of ['001_init.sql', '002_family.sql', '003_subscription.sql', '005_managed_profiles_timed.sql']) {
    await db.execScript(readFileSync(join(__dirname, '..', 'migrations', v), 'utf8'));
    await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ($1,'test')`, [v.replace(/\.sql$/, '')]);
  }
  const config = loadConfig(testEnv(over));
  const gateway = new CaptureGateway();
  const ocr = new FakeOcrGateway();
  const app = await buildApp({ config, db, gateway, ocrGateway: ocr });
  entry.app = app;
  return { app, db, gateway, ocr };
}

function headers(origin = ORIGIN) {
  return { origin, 'content-type': 'application/json' };
}

async function createInvite(db: DbPool, token = 'invite-sub-abcdef123456') {
  await db.query('INSERT INTO br.invitations(id, token_hmac) VALUES ($1,$2)', [randomUUID(), hmacHex(PEPPER, 'invite', token)]);
  return token;
}

async function signup(app: any, gateway: CaptureGateway, db: DbPool, inviteToken: string, phone = RESERVED_SYNTHETIC_PHONE) {
  await db.query('UPDATE br.otp_challenges SET last_sent_at=$1 WHERE phone_hmac=$2', [new Date(Date.now() - 120_000).toISOString(), hmacHex(PEPPER, 'phone', phone)]);
  const rq = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone, inviteToken } });
  const cid = rq.json().challengeId as string;
  const code = gateway.take(cid) ?? '424242';
  const v = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: headers(), payload: { challengeId: cid, code } });
  return v.headers['set-cookie'] as string;
}

async function directUser(db: DbPool, phone: string, memberCode: string) {
  const id = randomUUID();
  await db.query('INSERT INTO br.users(id, phone_hmac, member_code) VALUES ($1,$2,$3)', [id, hmacHex(PEPPER, 'phone', phone), memberCode]);
  const cookie = await forgeSession(db, id);
  return { id, cookie };
}

async function forgeSession(db: DbPool, userId: string): Promise<string> {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  await db.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)', [randomUUID(), hashToken(PEPPER, token), userId, new Date(Date.now() + 3600_000).toISOString()]);
  return `br_session=${token}`;
}

async function setSubscription(db: DbPool, userId: string, plan: 'free' | 'plus', status: 'free' | 'active' | 'canceling' | 'expired', periodEnd: string | null) {
  await db.query(
    `INSERT INTO br.subscriptions(user_id, plan, status, period_end) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id) DO UPDATE SET plan=EXCLUDED.plan, status=EXCLUDED.status, period_end=EXCLUDED.period_end`,
    [userId, plan, status, periodEnd],
  );
}

function pngBytes(size = 12000): Buffer {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([header, Buffer.alloc(Math.max(0, size - header.length))]);
}

describe('resolveEntitlements (pure)', () => {
  const future = new Date(Date.now() + 30 * 24 * 3600_000).toISOString();
  const past = new Date(Date.now() - 1000).toISOString();

  it('free/empty resolves to free limits', () => {
    const e = resolveEntitlements(DEFAULT_SUBSCRIPTION, Date.now());
    expect(e).toEqual({ plan: 'free', status: 'free', familyMembers: FREE_FAMILY_MEMBERS, ocrPerMonth: FREE_OCR_PER_MONTH });
  });

  it('plus active within period -> plus limits', () => {
    const rec: SubscriptionRecord = { plan: 'plus', status: 'active', monthlyPriceInr: 299, periodEnd: future };
    const e = resolveEntitlements(rec, Date.now());
    expect(e).toEqual({ plan: 'plus', status: 'active', familyMembers: PLUS_FAMILY_MEMBERS, ocrPerMonth: PLUS_OCR_PER_MONTH });
  });

  it('plus canceling within period -> still plus', () => {
    const rec: SubscriptionRecord = { plan: 'plus', status: 'canceling', monthlyPriceInr: 299, periodEnd: future };
    expect(resolveEntitlements(rec, Date.now()).familyMembers).toBe(PLUS_FAMILY_MEMBERS);
  });

  it('plus whose period has ended -> downgraded to free, status expired', () => {
    const rec: SubscriptionRecord = { plan: 'plus', status: 'canceling', monthlyPriceInr: 299, periodEnd: past };
    const e = resolveEntitlements(rec, Date.now());
    expect(e).toEqual({ plan: 'free', status: 'expired', familyMembers: FREE_FAMILY_MEMBERS, ocrPerMonth: FREE_OCR_PER_MONTH });
    const rec2: SubscriptionRecord = { plan: 'plus', status: 'expired', monthlyPriceInr: 299, periodEnd: null };
    expect(resolveEntitlements(rec2, Date.now()).plan).toBe('free');
  });

  it('utcMonthKey is YYYY-MM', () => {
    expect(utcMonthKey(new Date('2026-09-07T00:00:00Z'))).toBe('2026-09');
  });
});

describe('GET /subscription', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  it('requires auth (401)', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/v1/subscription' });
    expect(r.statusCode).toBe(401);
  });

  it('defaults to free with no usage; no-store', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    const r = await app.inject({ method: 'GET', url: '/api/v1/subscription', headers: { cookie: ck } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      plan: 'free', status: 'free', billingEnabled: false, monthlyPriceInr: null, periodEnd: null,
      limits: { familyMembers: 3, ocrPerMonth: 10 },
      usage: { ocrThisMonth: 0 },
    });
    expect(r.headers['cache-control']).toMatch(/no-store/);
  });

  it('forged client plan cannot upgrade: strict schema rejects plan fields and server stays free', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    const forged = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' }, plan: 'plus', status: 'active', billingEnabled: true } as any });
    expect(forged.statusCode).toBe(400); // mass assignment rejected
    const r = await app.inject({ method: 'GET', url: '/api/v1/subscription', headers: { cookie: ck } });
    expect(r.json().plan).toBe('free');
    const rows = (await db.query('SELECT count(*)::int AS c FROM br.subscriptions')).rows[0].c;
    expect(rows).toBe(0); // nothing operator-created by the client request
  });

  it('plus row (operator-created) reflects plus limits; no public grant path', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    const userId = me.json().user.id;
    await setSubscription(db, userId, 'plus', 'active', new Date(Date.now() + 30 * 24 * 3600_000).toISOString());
    const r = await app.inject({ method: 'GET', url: '/api/v1/subscription', headers: { cookie: ck } });
    expect(r.json()).toMatchObject({ plan: 'plus', status: 'active' });
    expect(r.json().limits).toEqual({ familyMembers: 10, ocrPerMonth: 60 });
  });

  it('expired paid period downgrades to free but keeps records and export', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    const userId = me.json().user.id;
    await setSubscription(db, userId, 'plus', 'canceling', new Date(Date.now() - 1000).toISOString());
    const r = await app.inject({ method: 'GET', url: '/api/v1/subscription', headers: { cookie: ck } });
    expect(r.json()).toMatchObject({ plan: 'free', status: 'expired' });
    expect(r.json().limits).toEqual({ familyMembers: 3, ocrPerMonth: 10 });
    const exp = await app.inject({ method: 'GET', url: '/api/v1/export', headers: { cookie: ck } });
    expect(exp.statusCode).toBe(200); // export still available after expiry
  });

  it('renders the configured monthly price when SUBSCRIPTION_MONTHLY_PRICE_INR is set', async () => {
    const { app: app2, db: db2, gateway: gw2 } = await setup({ SUBSCRIPTION_MONTHLY_PRICE_INR: '299' });
    const ck = await signup(app2, gw2, db2, await createInvite(db2));
    const r = await app2.inject({ method: 'GET', url: '/api/v1/subscription', headers: { cookie: ck } });
    expect(r.json().monthlyPriceInr).toBe(299);
  });
});

describe('family entitlement enforcement', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  async function linkByCode(cookie: string, code: string) {
    return app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie }, payload: { code } });
  }

  it('blocks new linking on downgrade without deleting existing links', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    const userId = me.json().user.id;
    await setSubscription(db, userId, 'plus', 'active', new Date(Date.now() + 30 * 24 * 3600_000).toISOString());
    for (let i = 0; i < 4; i++) {
      await directUser(db, `+9190000003${i}`, `M${i}0000AB`);
      const r = await linkByCode(ck, `M${i}0000AB`);
      expect(r.statusCode).toBe(201);
    }
    expect((await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie: ck } })).json().limit).toBe(10);
    await setSubscription(db, userId, 'free', 'free', null);
    const fam = await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie: ck } });
    expect(fam.json().limit).toBe(3);
    expect(fam.json().members).toHaveLength(4); // existing ties preserved
    await directUser(db, '+919000000034', 'M40000CD');
    const over = await linkByCode(ck, 'M40000CD');
    expect(over.statusCode).toBe(429);
    expect(over.json().error.code).toBe('family_limit');
  });
});

describe('OCR monthly quota', () => {
  let app: any, db: DbPool, gateway: CaptureGateway, ocr: FakeOcrGateway;
  beforeEach(async () => { ({ app, db, gateway, ocr } = await setup()); });

  it('successful extraction increments monthly usage; GET /subscription reflects it', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    ocr.reply = '{"kind":"report","title":"T","reportDate":"2026-08-01","labName":null,"results":[{"testName":"Hb","value":"13.2"}]}';
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie: ck }, payload: { imageBase64: pngBytes().toString('base64'), mimeType: 'image/png' } });
    expect(r.statusCode).toBe(200);
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    const userId = me.json().user.id;
    const sub = await app.inject({ method: 'GET', url: '/api/v1/subscription', headers: { cookie: ck } });
    expect(sub.json().usage.ocrThisMonth).toBe(1);
    const row = (await db.query('SELECT count FROM br.ocr_monthly_usage WHERE user_id=$1', [userId])).rows;
    expect(row).toHaveLength(1);
    expect(row[0].count).toBe(1);
  });

  it('returns 429 ocr_monthly_limit + Retry-After at the free monthly cap', async () => {
    const ck = await signup(app, gateway, db, await createInvite(db));
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    const userId = me.json().user.id;
    await db.query('INSERT INTO br.ocr_monthly_usage(user_id, month, count) VALUES ($1,$2,$3)', [userId, utcMonthKey(), FREE_OCR_PER_MONTH]);
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie: ck }, payload: { imageBase64: pngBytes().toString('base64'), mimeType: 'image/png' } });
    expect(r.statusCode).toBe(429);
    expect(r.json()).toEqual({ error: { code: 'ocr_monthly_limit', message: 'Request failed' } });
    expect(r.headers['retry-after']).toMatch(/^\d+$/);
    expect(ocr.calls.length).toBe(0); // no provider work when over quota
  });
});
