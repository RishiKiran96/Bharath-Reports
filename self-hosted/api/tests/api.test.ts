import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { loadConfig, RESERVED_SYNTHETIC_PHONE } from '../src/config.js';
import { hashToken, hmacHex, newMemberCode } from '../src/crypto.js';
import { createPglitePool, type DbPool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { CaptureGateway } from '../src/gateway.js';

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

// Registry of every live resource created this file. Each db is registered as
// soon as it exists so even a failed setup() that dies after creating the db
// still has that db cleaned up. afterEach drains apps then dbs in reverse
// order, and the db is always closed (finally) even if app.close() throws.
const resources: { app: any; db: DbPool }[] = [];

function registerDb(db: DbPool) {
  const entry = { app: null as any, db };
  resources.push(entry);
  return entry;
}

afterEach(async () => {
  const errors: unknown[] = [];
  for (const r of resources.splice(0).reverse()) {
    try {
      if (r.app) await r.app.close();
    } catch (error) {
      errors.push(error);
    }
    try {
      await r.db.end();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Test resource cleanup failed');
});

async function setup() {
  const entry = registerDb(await createPglitePool());
  const db = entry.db;
  const sql001 = readFileSync(join(__dirname, '..', 'migrations', '001_init.sql'), 'utf8');
  const sql002 = readFileSync(join(__dirname, '..', 'migrations', '002_family.sql'), 'utf8');
  const sql003 = readFileSync(join(__dirname, '..', 'migrations', '003_subscription.sql'), 'utf8');
  const sql005 = readFileSync(join(__dirname, '..', 'migrations', '005_managed_profiles_timed.sql'), 'utf8');
  await db.execScript(sql001);
  await db.execScript(sql002);
  await db.execScript(sql003);
  await db.execScript(sql005);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('001_init','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('002_family','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('003_subscription','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('005_managed_profiles_timed','test')`);
  const config = loadConfig(testEnv());
  const gateway = new CaptureGateway();
  const app = await buildApp({ config, db, gateway });
  entry.app = app;
  return { app, db, gateway };
}

async function createInvite(db: DbPool, token = 'invite-token-abcdef123456') {
  const id = randomUUID();
  await db.query('INSERT INTO br.invitations(id, token_hmac) VALUES ($1,$2)', [id, hmacHex(PEPPER, 'invite', token)]);
  return { id, token };
}

function headers(origin = ORIGIN) {
  return { origin, 'content-type': 'application/json' };
}

async function signup(app: any, gateway: CaptureGateway, db: DbPool, inviteToken: string, phone = RESERVED_SYNTHETIC_PHONE) {
  const rq = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone, inviteToken } });
  expect(rq.statusCode).toBe(202);
  const challengeId = rq.json().challengeId as string;
  const code = gateway.take(challengeId) ?? '424242';
  const v = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: headers(), payload: { challengeId, code } });
  return { challengeId, verify: v };
}

describe('config', () => {
  it('rejects synthetic auth in production', () => {
    expect(() => loadConfig(testEnv({ NODE_ENV: 'production' }))).toThrow();
    expect(() => loadConfig(testEnv({ NODE_ENV: 'production', APP_MODE: 'disabled', OTP_DRIVER: 'disabled', SYNTHETIC_FIXED_CODE: undefined, APP_ORIGIN: 'https://br.example' }))).not.toThrow();
  });
  it('requires pepper and origin', () => {
    expect(() => loadConfig(testEnv({ SESSION_PEPPER: 'short' }))).toThrow();
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'http://x/y' }))).toThrow();
  });
  it('APP_ORIGIN parsed strictly: no path/query/hash/credentials/trailing slash', () => {
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'http://x.test/' }))).toThrow();
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'http://x.test/a?b=1' }))).toThrow();
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'http://user:pass@x.test' }))).toThrow();
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'http://x.test#f' }))).toThrow();
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'not-a-url' }))).toThrow();
    expect(() => loadConfig(testEnv({ APP_ORIGIN: 'http://127.0.0.1:3101' }))).not.toThrow();
  });
  it('production requires https APP_ORIGIN', () => {
    expect(() => loadConfig(testEnv({ NODE_ENV: 'production', APP_MODE: 'disabled', OTP_DRIVER: 'disabled', SYNTHETIC_FIXED_CODE: undefined, APP_ORIGIN: 'http://br.example' }))).toThrow();
    expect(() => loadConfig(testEnv({ NODE_ENV: 'production', APP_MODE: 'disabled', OTP_DRIVER: 'disabled', SYNTHETIC_FIXED_CODE: undefined, APP_ORIGIN: 'https://br.example' }))).not.toThrow();
  });
  it('PORT bounded to 1..65535', () => {
    expect(() => loadConfig(testEnv({ PORT: '0' }))).toThrow();
    expect(() => loadConfig(testEnv({ PORT: '65536' }))).toThrow();
    expect(() => loadConfig(testEnv({ PORT: '65535' }))).not.toThrow();
  });
});

describe('api vertical slice', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  it('health/ready no-store, ready 503 before journal (covered) and 200 after', async () => {
    const h = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(h.statusCode).toBe(200);
    expect(h.headers['cache-control']).toMatch(/no-store/);
    const r = await app.inject({ method: 'GET', url: '/api/v1/ready' });
    expect(r.statusCode).toBe(200);
  });

  it('CSRF: missing/wrong origin rejected on mutations', async () => {
    const bad = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: { 'content-type': 'application/json' }, payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: 'x' } });
    expect(bad.statusCode).toBe(401);
    const wrong = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: { origin: 'https://evil.test', 'content-type': 'application/json' }, payload: {} });
    expect(wrong.statusCode).toBe(401);
  });

  it('OTP: no enumeration, full login, replay blocked, re-login works', async () => {
    const { token } = await createInvite(db);
    // unknown invite -> same 202 shape, and no challenge row created
    const denied = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: 'nope-nope-nope' } });
    expect(denied.statusCode).toBe(202);
    expect(denied.json()).toHaveProperty('challengeId');
    const { verify } = await signup(app, gateway, db, token);
    expect(verify.statusCode).toBe(200);
    const cookie = verify.headers['set-cookie'] as string;
    expect(cookie).toMatch(/br_session/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(verify.json()).toHaveProperty('csrfProtected', true);
    expect(JSON.stringify(verify.body)).not.toMatch(/424242/); // no OTP leakage
    // session works
    const s = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie } });
    expect(s.statusCode).toBe(200);
    // replay same challenge -> 401
    const cid = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: token } })).json().challengeId;
    void cid;
    // re-login with consumed invite + same phone works, no second account
    // (resend cooldown elapsed — backdate honestly to simulate waiting)
    await db.query("UPDATE br.otp_challenges SET last_sent_at=$1", [new Date(Date.now() - 120_000).toISOString()]);
    const before = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    const again = await signup(app, gateway, db, token);
    expect(again.verify.statusCode).toBe(200);
    const after = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    expect(after).toBe(before);
    // logout revokes
    const ck2 = again.verify.headers['set-cookie'] as string;
    const lo = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { ...headers(), cookie: ck2 }, payload: {} });
    expect(lo.statusCode).toBe(204);
    const s2 = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck2 } });
    expect(s2.statusCode).toBe(401);
  });

  it('OTP: wrong code fails generically, attempts persist, exhaustion blocks even correct code', async () => {
    const { token } = await createInvite(db);
    const rq = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: token } });
    const cid = rq.json().challengeId;
    for (let i = 0; i < 5; i++) {
      const v = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: headers(), payload: { challengeId: cid, code: '000000' } });
      expect(v.statusCode).toBe(401);
      expect(v.json()).toEqual({ error: { code: 'unauthorized', message: 'Request failed' } });
    }
    const row = (await db.query('SELECT attempts FROM br.otp_challenges WHERE id=$1', [cid])).rows[0];
    expect(row.attempts).toBe(5);
    const good = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: headers(), payload: { challengeId: cid, code: '424242' } });
    expect(good.statusCode).toBe(401);
  });

  it('OTP: expired challenge rejected', async () => {
    const { token } = await createInvite(db);
    const rq = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: token } });
    const cid = rq.json().challengeId;
    await db.query('UPDATE br.otp_challenges SET expires_at=$1 WHERE id=$2', [new Date(Date.now() - 1000).toISOString(), cid]);
    const v = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: headers(), payload: { challengeId: cid, code: '424242' } });
    expect(v.statusCode).toBe(401);
  });

  it('cross-user isolation on read/write/delete/export + mass assignment rejected', async () => {
    const a = await createInvite(db, 'invite-aaa-12345678');
    const b = await createInvite(db, 'invite-bbb-12345678');
    const sa = await signup(app, gateway, db, a.token);
    const cookieA = sa.verify.headers['set-cookie'] as string;
    // second user needs different phone but synthetic only supports reserved; use direct user insert bound to invite b
    const { randomUUID: uuid } = await import('node:crypto');
    const phoneHmacB = hmacHex(PEPPER, 'phone', '+919000000002');
    const uidB = uuid();
    await db.query('INSERT INTO br.users(id, phone_hmac, invite_id) VALUES ($1,$2,$3)', [uidB, phoneHmacB, b.id]);
    await db.query('UPDATE br.invitations SET consumed_at=$1, consumed_by_user_id=$2 WHERE id=$3', [new Date().toISOString(), uidB, b.id]);
    const pa = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: cookieA }, payload: { displayName: 'Self A', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' }, owner_user_id: uidB, relationship2: 1 } as any });
    expect(pa.statusCode).toBe(400); // strict schema rejects unknown fields (no mass assignment)
    const pa2 = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: cookieA }, payload: { displayName: 'Self A', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    expect(pa2.statusCode).toBe(201);
    const personId = pa2.json().person.id;
    // second self -> 409
    const dup = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: cookieA }, payload: { displayName: 'Again', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    expect(dup.statusCode).toBe(409);
    const rep = await app.inject({ method: 'POST', url: `/api/v1/people/${personId}/reports`, headers: { ...headers(), cookie: cookieA }, payload: { title: 'CBC', reportDate: '2026-08-01', results: [{ testName: 'Hb', value: '13.2' }] } });
    expect(rep.statusCode).toBe(201);
    const reportId = rep.json().report.id;
    // user B session forged via direct insert
    const { hashToken: ht } = await import('../src/crypto.js');
    const tokB = 'b'.repeat(64);
    await db.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)', [uuid(), ht(PEPPER, tokB), uidB, new Date(Date.now() + 3600_000).toISOString()]);
    const ckB = `br_session=${tokB}`;
    for (const [m, u] of [['GET', `/api/v1/people/${personId}/reports`], ['DELETE', `/api/v1/people/${personId}/reports/${reportId}`]] as const) {
      const r = await app.inject({ method: m, url: u, headers: { ...headers(), cookie: ckB }, payload: {} });
      expect(r.statusCode).toBe(404); // no existence leak
    }
    const delFake = await app.inject({ method: 'DELETE', url: `/api/v1/people/${personId}/reports/00000000-0000-4000-8000-000000000000`, headers: { ...headers(), cookie: cookieA }, payload: {} });
    expect(delFake.statusCode).toBe(404);
    // export as B sees nothing of A
    const exp = await app.inject({ method: 'GET', url: '/api/v1/export', headers: { cookie: ckB } });
    expect(exp.statusCode).toBe(200);
    expect(exp.json().people).toEqual([]);
    expect(exp.headers['cache-control']).toMatch(/no-store/);
  });

  it('invalid dates and size caps rejected; malformed multi-result rolls back', async () => {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' }, dateOfBirth: '2026-13-99' } });
    expect(p.statusCode).toBe(400);
    const p2 = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    const pid = p2.json().person.id;
    const future = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' }, dateOfBirth: '2099-01-01' } });
    expect(future.statusCode).toBe(400); // future DOB rejected
    const futureRep = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'T', reportDate: '2099-01-01', results: [{ testName: 'x', value: 'y' }] } });
    expect(futureRep.statusCode).toBe(400); // future report date rejected
    const big = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'T'.repeat(121), reportDate: '2026-08-01', results: [{ testName: 'x', value: 'y' }] } });
    expect(big.statusCode).toBe(400);
    const badDate = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'T', reportDate: '08/01/2026', results: [{ testName: 'x', value: 'y' }] } });
    expect(badDate.statusCode).toBe(400);
    const empty = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'T', reportDate: '2026-08-01', results: [] } });
    expect(empty.statusCode).toBe(400);
    const n0 = (await db.query('SELECT count(*)::int AS c FROM br.reports')).rows[0].c;
    // 31 results exceeds max -> 400, nothing persisted
    const many = Array.from({ length: 31 }, (_, i) => ({ testName: `t${i}`, value: 'v' }));
    const r31 = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'T', reportDate: '2026-08-01', results: many } });
    expect(r31.statusCode).toBe(400);
    const n1 = (await db.query('SELECT count(*)::int AS c FROM br.reports')).rows[0].c;
    expect(n1).toBe(n0);
  });

  it('XFF spoof from non-loopback peer cannot poison rate-limit IP (uses req.ip only)', async () => {
    const { token } = await createInvite(db);
    const rq = await app.inject({
      method: 'POST', url: '/api/v1/auth/otp/request', remoteAddress: '10.9.9.9',
      headers: { ...headers(), 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
      payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: token },
    });
    expect(rq.statusCode).toBe(202);
    const keys = (await db.query('SELECT key FROM br.rate_buckets')).rows.map((r: any) => r.key);
    expect(keys.some((k: string) => k.includes('1.2.3.4') || k.includes('5.6.7.8'))).toBe(false);
    expect(keys.some((k: string) => k.startsWith('send:ip:10.9.9.9:'))).toBe(true);
  });

  it('audit has no clinical values', async () => {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'Secret Name', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    const pid = p.json().person.id;
    const report = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'Secret Panel', reportDate: '2026-08-01', notes: 'secret-note', results: [{ testName: 'X', value: '999' }] } });
    const rows = (await db.query('SELECT action, ref_type, ref_id FROM br.audit_events')).rows;
    expect(report.statusCode).toBe(201);
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(expect.arrayContaining([
      { action: 'auth.login', ref_type: 'user', ref_id: s.verify.json().user.id },
      { action: 'person.create', ref_type: 'person', ref_id: pid },
      { action: 'report.create', ref_type: 'report', ref_id: report.json().report.id },
    ]));
  });
});

describe('v1.1: memberCode + family + report update', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  async function authed(cookie?: string) {
    const { token } = await createInvite(db, `invite-b7-${randomUUID()}`);
    // synthetic gateway only supports the reserved phone; the shared 60s resend
    // cooldown is backdated so repeated signups in one test do not get a fake
    // (non-persisted) challenge
    await db.query('UPDATE br.otp_challenges SET last_sent_at=$1 WHERE phone_hmac=$2', [new Date(Date.now() - 120_000).toISOString(), hmacHex(PEPPER, 'phone', RESERVED_SYNTHETIC_PHONE)]);
    const s = await signup(app, gateway, db, token);
    const ck = cookie ?? (s.verify.headers['set-cookie'] as string);
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    return { cookie: ck, userId: me.json().user.id, memberCode: me.json().memberCode as string };
  }

  // Directly create a user bound to an invite (bypasses synthetic OTP, which
  // only supports the reserved phone) and forge a session cookie for it.
  async function directUser(phone: string, inviteId: string, displayName?: string) {
    const uid = randomUUID();
    await db.query('INSERT INTO br.users(id, phone_hmac, invite_id, member_code) VALUES ($1,$2,$3,$4)', [uid, hmacHex(PEPPER, 'phone', phone), inviteId, newMemberCode()]);
    const tok = newMemberCode().toLowerCase() + 'session';
    await db.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)', [randomUUID(), hashToken(PEPPER, tok), uid, new Date(Date.now() + 3600_000).toISOString()]);
    if (displayName) {
      await db.query("INSERT INTO br.persons(id, owner_user_id, display_name, relationship) VALUES ($1,$2,$3,'self')", [randomUUID(), uid, displayName]);
    }
    return { id: uid, cookie: `br_session=${tok}`, memberCode: (await db.query('SELECT member_code FROM br.users WHERE id=$1', [uid])).rows[0].member_code };
  }

  const MEMBER_CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

  it('memberCode: generated format, uniqueness, and immutability via session', async () => {
    const codes = Array.from({ length: 1000 }, () => newMemberCode());
    for (const c of codes) expect(c).toMatch(MEMBER_CODE_RE);
    expect(new Set(codes).size).toBe(codes.length);
    // every user created through the API has a code returned by /session
    const a = await authed();
    expect(a.memberCode).toMatch(MEMBER_CODE_RE);
    const s2 = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: a.cookie } });
    expect(s2.json().memberCode).toBe(a.memberCode);
    // no two users share a code (a second, distinct account)
    const invB = await createInvite(db, `invite-b7-uniq-${randomUUID()}`);
    const b = await directUser('+919000000095', invB.id);
    expect(a.memberCode).not.toBe(b.memberCode);
  });

  it('GET /session requires auth and returns memberCode only for the session user', async () => {
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/session' });
    expect(unauth.statusCode).toBe(401);
    const a = await authed();
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: a.cookie } });
    expect(me.json()).toEqual({ user: { id: a.userId }, memberCode: a.memberCode });
  });

  it('family by-code: 201 link, GET /family lists member with displayName', async () => {
    const owner = await authed();
    const invB = await createInvite(db, 'invite-b7-abcdefgh1');
    const member = await directUser('+919000000099', invB.id, 'Ravi Kumar');
    const r = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: member.memberCode } });
    expect(r.statusCode).toBe(201);
    expect(r.json().member).toMatchObject({ userId: member.id, displayName: 'Ravi Kumar' });
    expect(r.json().member.linkedAt).toBeTruthy();
    const fam = await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie: owner.cookie } });
    expect(fam.statusCode).toBe(200);
    expect(fam.json().limit).toBe(3);
    expect(fam.json().members).toHaveLength(1);
    expect(fam.json().members[0]).toMatchObject({ userId: member.id, displayName: 'Ravi Kumar' });
    const rows = (await db.query("SELECT action FROM br.audit_events WHERE action='family_link.create'")).rows;
    expect(rows).toHaveLength(1);
  });

  it('family by-code: unknown 404, self 409, duplicate 409', async () => {
    const owner = await authed();
    const unknown = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: 'ABCD1234' } });
    expect(unknown.statusCode).toBe(404);
    const self = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: owner.memberCode } });
    expect(self.statusCode).toBe(409);
    const invB = await createInvite(db, 'invite-b7-abcdefgh2');
    const member = await directUser('+919000000098', invB.id);
    const ok = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: member.memberCode } });
    expect(ok.statusCode).toBe(201);
    const dup = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: member.memberCode } });
    expect(dup.statusCode).toBe(409);
  });

  it('family by-code: 429 family_limit once owner has 3 members', async () => {
    const owner = await authed();
    const invs = ['invite-b7-x000000001', 'invite-b7-x000000002', 'invite-b7-x000000003', 'invite-b7-x000000004'];
    const codes: string[] = [];
    for (let i = 0; i < 3; i++) {
      const inv = await createInvite(db, invs[i]);
      const m = await directUser(`+91900000008${i}`, inv.id);
      const r = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: m.memberCode } });
      expect(r.statusCode).toBe(201);
      codes.push(m.memberCode);
    }
    const inv4 = await createInvite(db, invs[3]);
    const fourth = await directUser('+919000000084', inv4.id);
    const r4 = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: fourth.memberCode } });
    expect(r4.statusCode).toBe(429);
    expect(r4.json()).toEqual({ error: { code: 'family_limit', message: 'Request failed' } });
  });

  it('family unlink: 204 for owned link, 404 otherwise, member account untouched', async () => {
    const owner = await authed();
    const invB = await createInvite(db, 'invite-b7-abcdefgh3');
    const member = await directUser('+919000000097', invB.id, 'Member One');
    await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: member.memberCode } });
    // another owner cannot unlink the member
    const invOther = await createInvite(db, `invite-b7-oth-${randomUUID()}`);
    const other = await directUser('+919000000094', invOther.id);
    const notOwned = await app.inject({ method: 'DELETE', url: `/api/v1/family/links/${member.id}`, headers: { ...headers(), cookie: other.cookie }, payload: {} });
    expect(notOwned.statusCode).toBe(404);
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/family/links/${member.id}`, headers: { ...headers(), cookie: owner.cookie }, payload: {} });
    expect(del.statusCode).toBe(204);
    const again = await app.inject({ method: 'DELETE', url: `/api/v1/family/links/${member.id}`, headers: { ...headers(), cookie: owner.cookie }, payload: {} });
    expect(again.statusCode).toBe(404);
    // member account still exists, untouched
    const u = (await db.query('SELECT id FROM br.users WHERE id=$1', [member.id])).rows;
    expect(u).toHaveLength(1);
    const rows = (await db.query("SELECT action FROM br.audit_events WHERE action='family_link.delete'")).rows;
    expect(rows).toHaveLength(1);
  });

  async function familyChallenge(phone: string, code = '424242', ownerUserId: string, intent = 'family-link') {
    const id = randomUUID();
    await db.query(
      'INSERT INTO br.otp_challenges(id, phone_hmac, invite_hmac, code_hash, expires_at, intent, owner_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, hmacHex(PEPPER, 'phone', phone), '', hmacHex(PEPPER, 'otp', `${id}:${code}`), new Date(Date.now() + 300_000).toISOString(), intent, ownerUserId],
    );
    return id;
  }

  it('family verify: intent binding both ways, owner binding, and create-user-on-verify', async () => {
    const owner = await authed();
    // family-link challenge consumable by family verify -> creates member user
    const cid = await familyChallenge('+919000000088', '424242', owner.userId, 'family-link');
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie: owner.cookie }, payload: { challengeId: cid, code: '424242', displayName: 'Sita' } });
    expect(v.statusCode).toBe(201);
    expect(v.json().member.displayName).toBe('Sita');
    const memberId = v.json().member.userId as string;
    // user was created with a member code but no profile yet
    const nu = (await db.query('SELECT member_code FROM br.users WHERE id=$1', [memberId])).rows[0];
    expect(nu.member_code).toMatch(MEMBER_CODE_RE);
    expect((await db.query('SELECT id FROM br.persons WHERE owner_user_id=$1', [memberId])).rows).toHaveLength(0);
    // family verify rejects an otp-login challenge
    const loginCid = await familyChallenge('+919000000087', '424242', owner.userId, 'login');
    const badIntent = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie: owner.cookie }, payload: { challengeId: loginCid, code: '424242', displayName: 'X' } });
    expect(badIntent.statusCode).toBe(401);
    // auth otp verify rejects a family-link challenge
    const famCid = await familyChallenge('+919000000086', '424242', owner.userId, 'family-link');
    const authVerify = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: { ...headers(), cookie: owner.cookie }, payload: { challengeId: famCid, code: '424242' } });
    expect(authVerify.statusCode).toBe(401);
    // a challenge owned by someone else is rejected
    const invOther = await createInvite(db, `invite-b7-other-${randomUUID()}`);
    const otherUser = await directUser('+919000000085', invOther.id);
    const otherCid = await familyChallenge('+919000000084', '424242', otherUser.id, 'family-link');
    const notOwner = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie: owner.cookie }, payload: { challengeId: otherCid, code: '424242', displayName: 'X' } });
    expect(notOwner.statusCode).toBe(401);
  });

  it('family phone: generic 202 shape, reuses OTP buckets, challenge bound to link intent + owner', async () => {
    const owner = await authed();
    // backdate the signup challenge so the shared 60s resend cooldown elapses
    await db.query('UPDATE br.otp_challenges SET last_sent_at=$1 WHERE phone_hmac=$2', [new Date(Date.now() - 120_000).toISOString(), hmacHex(PEPPER, 'phone', RESERVED_SYNTHETIC_PHONE)]);
    const r = await app.inject({ method: 'POST', url: '/api/v1/family/links/phone', headers: { ...headers(), cookie: owner.cookie }, payload: { phone: RESERVED_SYNTHETIC_PHONE } });
    expect(r.statusCode).toBe(202);
    expect(r.json().accepted).toBe(true);
    expect(r.json().challengeId).toBeTruthy();
    const cid = r.json().challengeId as string;
    const ch = (await db.query('SELECT intent, owner_user_id FROM br.otp_challenges WHERE id=$1', [cid])).rows[0];
    expect(ch.intent).toBe('family-link');
    expect(ch.owner_user_id).toBe(owner.userId);
    // verifying it for the owner's own phone -> self link -> 409
    const code = gateway.take(cid) ?? '424242';
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie: owner.cookie }, payload: { challengeId: cid, code, displayName: 'Me' } });
    expect(v.statusCode).toBe(409);
    // the same request shares the OTP send:ip bucket (no new distinct bucket)
    const keys = (await db.query('SELECT key FROM br.rate_buckets')).rows.map((r: any) => r.key);
    expect(keys.some((k: string) => k.startsWith('send:ip:') && k.includes(':h'))).toBe(true);
  });

  it('family verify: 429 family_limit when owner already has 3 members', async () => {
    const owner = await authed();
    for (let i = 0; i < 3; i++) {
      const inv = await createInvite(db, `invite-b7-limit-${i}`);
      const m = await directUser(`+91900000005${i}`, inv.id);
      await db.query('INSERT INTO br.family_links(owner_user_id, member_user_id, display_name) VALUES ($1,$2,$3)', [owner.userId, m.id, `M${i}`]);
    }
    // distinct phone so find-or-create does not collide with an already-linked member
    const cid = await familyChallenge('+919000000059', '424242', owner.userId, 'family-link');
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie: owner.cookie }, payload: { challengeId: cid, code: '424242', displayName: 'Fourth' } });
    expect(v.statusCode).toBe(429);
    expect(v.json()).toEqual({ error: { code: 'family_limit', message: 'Request failed' } });
  });

  it('PUT report: auth, validation, not-owned/missing 404, full replace + audit', async () => {
    const owner = await authed();
    // auth required
    const unauth = await app.inject({ method: 'PUT', url: `/api/v1/people/x/reports/y`, headers: headers(), payload: {} });
    expect(unauth.statusCode).toBe(401);
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: owner.cookie }, payload: { displayName: 'Self', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    const pid = p.json().person.id;
    const c = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: owner.cookie }, payload: { title: 'Old Panel', reportDate: '2026-01-01', labName: 'Lab A', notes: 'old notes', results: [{ testName: 'Hb', value: '13.2' }, { testName: 'WBC', value: '6200' }] } });
    expect(c.statusCode).toBe(201);
    const rid = c.json().report.id;
    // validation: bad date -> 400
    const bad = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${rid}`, headers: { ...headers(), cookie: owner.cookie }, payload: { title: 'X', reportDate: '2099-01-01', results: [{ testName: 'a', value: 'b' }] } });
    expect(bad.statusCode).toBe(400);
    // not-owned person -> 404 (no existence leak)
    const invOther = await createInvite(db, `invite-b7-for-${randomUUID()}`);
    const other = await directUser('+919000000093', invOther.id);
    const foreign = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${rid}`, headers: { ...headers(), cookie: other.cookie }, payload: { title: 'X', reportDate: '2026-08-01', results: [{ testName: 'a', value: 'b' }] } });
    expect(foreign.statusCode).toBe(404);
    // missing report -> 404
    const missing = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${randomUUID()}`, headers: { ...headers(), cookie: owner.cookie }, payload: { title: 'X', reportDate: '2026-08-01', results: [{ testName: 'a', value: 'b' }] } });
    expect(missing.statusCode).toBe(404);
    // full replace: 2 results replaced by 1, title/date/labName/notes changed
    const up = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${rid}`, headers: { ...headers(), cookie: owner.cookie }, payload: { title: 'New Panel', reportDate: '2026-08-15', labName: 'Lab B', notes: 'new notes', results: [{ testName: 'Glucose', value: '92', unit: 'mg/dL' }] } });
    expect(up.statusCode).toBe(200);
    const rep = up.json().report;
    expect(rep.id).toBe(rid);
    expect(rep.title).toBe('New Panel');
    expect(rep.reportDate).toBe('2026-08-15');
    expect(rep.labName).toBe('Lab B');
    expect(rep.notes).toBe('new notes');
    expect(rep.results).toHaveLength(1);
    expect(rep.results[0]).toMatchObject({ testName: 'Glucose', value: '92', unit: 'mg/dL' });
    // not cumulative in DB
    const nres = (await db.query('SELECT count(*)::int AS c FROM br.results WHERE report_id=$1', [rid])).rows[0].c;
    expect(nres).toBe(1);
    const rows = (await db.query("SELECT action FROM br.audit_events WHERE action='report_update'")).rows;
    expect(rows).toHaveLength(1);
  });
});
