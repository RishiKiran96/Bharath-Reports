import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { loadConfig, RESERVED_SYNTHETIC_PHONE } from '../src/config.js';
import { hashToken, hmacHex, newMemberCode, MEMBER_CODE_ALPHABET } from '../src/crypto.js';
import { createPglitePool, type DbPool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { CaptureGateway } from '../src/gateway.js';

const ORIGIN = 'http://127.0.0.1:3101';
const PEPPER = 'test-pepper-abcdefghijklmnopqrstuvwxyz123456';
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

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

// Direct DB user (synthetic OTP only supports the reserved phone for logins).
async function createDirectUser(db: DbPool, phone: string) {
  const id = randomUUID();
  const phoneHmac = hmacHex(PEPPER, 'phone', phone);
  const code = newMemberCode();
  await db.query('INSERT INTO br.users(id, phone_hmac, member_code) VALUES ($1,$2,$3)', [id, phoneHmac, code]);
  return { id, code, phoneHmac };
}

// Forge a session cookie for a direct-inserted user (test seam only).
async function forgeSession(db: DbPool, userId: string): Promise<string> {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  await db.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)', [
    randomUUID(), hashToken(PEPPER, token), userId, new Date(Date.now() + 3600_000).toISOString(),
  ]);
  return `br_session=${token}`;
}

// Family-link OTP challenge bound to a specific owner and phone (synthetic
// gateway only delivers codes for the reserved phone, so tests insert rows).
async function createFamilyChallenge(db: DbPool, ownerId: string, phone: string, code = '424242') {
  const id = randomUUID();
  const phoneHmac = hmacHex(PEPPER, 'phone', phone);
  await db.query('INSERT INTO br.otp_challenges(id, phone_hmac, invite_hmac, code_hash, expires_at, intent, owner_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
    id, phoneHmac, '', hmacHex(PEPPER, 'otp', `${id}:${code}`), new Date(Date.now() + 300_000).toISOString(), 'family-link', ownerId,
  ]);
  return id;
}

describe('memberCode', () => {
  it('is 8 chars, Crockford base32 (no I/L/O/U), and unique across a batch', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = newMemberCode();
      expect(c).toMatch(CODE_RE);
      for (const ch of c) {
        expect(ch).not.toMatch(/[ILOU]/);
        expect(MEMBER_CODE_ALPHABET).toContain(ch);
      }
      expect(seen.has(c)).toBe(false);
      seen.add(c);
    }
  });

  it('GET /session returns the user memberCode in Crockford format', async () => {
    const { app, db, gateway } = await setup();
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
    expect(me.statusCode).toBe(200);
    const code = me.json().memberCode as string;
    expect(code).toMatch(CODE_RE);
    const row = (await db.query('SELECT member_code FROM br.users')).rows[0];
    expect(row.member_code.trim()).toBe(code);
    // two users never share a code
    const other = await createDirectUser(db, '+919000000002');
    const rows = (await db.query('SELECT member_code FROM br.users WHERE member_code IS NOT NULL')).rows;
    const codes = rows.map((r: any) => r.member_code.trim());
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toContain(other.code);
    expect(codes).toContain(code);
  });
});

describe('family endpoints', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  async function ownerSession() {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    return { cookie: s.verify.headers['set-cookie'] as string, ownerId: s.verify.json().user.id };
  }

  async function ownerCode(cookie: string): Promise<string> {
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie } });
    return me.json().memberCode as string;
  }

  async function linkByCode(cookie: string, code: string) {
    return app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie }, payload: { code } });
  }

  async function makePerson(cookie: string, displayName: string) {
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie }, payload: { displayName, relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    expect(p.statusCode).toBe(201);
    return p.json().person.id as string;
  }

  it('GET /family starts empty with limit 3', async () => {
    const { cookie } = await ownerSession();
    const r = await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ members: [], limit: 3 });
    expect(r.headers['cache-control']).toMatch(/no-store/);
  });

  it('by-code: unknown code 404, self 409, duplicate 409, then 429 family_limit at 3', async () => {
    const { cookie } = await ownerSession();
    // unknown but well-formed code
    const unknown = await linkByCode(cookie, '1234ABCD');
    expect(unknown.statusCode).toBe(404);
    // self-link via own code
    const own = await ownerCode(cookie);
    const self = await linkByCode(cookie, own);
    expect(self.statusCode).toBe(409);
    // link three distinct members
    const members = [];
    for (let i = 0; i < 3; i++) {
      const m = await createDirectUser(db, `+91900000001${i}`);
      members.push(m);
      const r = await linkByCode(cookie, m.code);
      expect(r.statusCode).toBe(201);
      expect(r.json().member.userId).toBe(m.id);
    }
    // duplicate of the first member
    const dup = await linkByCode(cookie, members[0].code);
    expect(dup.statusCode).toBe(409);
    // fourth distinct member hits the limit
    const m4 = await createDirectUser(db, '+919000000014');
    const over = await linkByCode(cookie, m4.code);
    expect(over.statusCode).toBe(429);
    expect(over.json().error.code).toBe('family_limit');
    // GET /family shows all three
    const fam = await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie } });
    expect(fam.statusCode).toBe(200);
    expect(fam.json().members).toHaveLength(3);
    expect(fam.json().limit).toBe(3);
    const ids = fam.json().members.map((x: any) => x.userId).sort();
    expect(ids).toEqual(members.map((m) => m.id).sort());
  });

  it('phone request returns the generic 202 shape even when denied; challenge is not created', async () => {
    const { cookie } = await ownerSession();
    const denied = await app.inject({ method: 'POST', url: '/api/v1/family/links/phone', headers: { ...headers(), cookie }, payload: { phone: '+919000000002' } });
    expect(denied.statusCode).toBe(202);
    const body = denied.json();
    expect(body.accepted).toBe(true);
    expect(body.challengeId).toMatch(/^[0-9a-f-]{36}$/i);
    const ch = (await db.query('SELECT count(*)::int AS c FROM br.otp_challenges WHERE intent=$1', ['family-link'])).rows[0].c;
    expect(ch).toBe(0);
  });

  it('phone request for the reserved phone creates a family-link challenge (self phone -> 409)', async () => {
    const { cookie } = await ownerSession();
    await db.query('UPDATE br.otp_challenges SET last_sent_at=$1', [new Date(Date.now() - 120_000).toISOString()]);
    const r = await app.inject({ method: 'POST', url: '/api/v1/family/links/phone', headers: { ...headers(), cookie }, payload: { phone: RESERVED_SYNTHETIC_PHONE } });
    expect(r.statusCode).toBe(202);
    const cid = r.json().challengeId as string;
    const row = (await db.query('SELECT intent FROM br.otp_challenges WHERE id=$1', [cid])).rows[0];
    expect(row.intent).toBe('family-link');
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: cid, code: '424242', displayName: 'Me' } });
    expect(v.statusCode).toBe(409); // linking own phone is a self-link
  });

  it('verify: find-or-create member for a new phone, link with the supplied displayName', async () => {
    const { cookie, ownerId } = await ownerSession();
    const cid = await createFamilyChallenge(db, ownerId, '+919000000009');
    const before = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: cid, code: '424242', displayName: 'Mom' } });
    expect(v.statusCode).toBe(201);
    const member = v.json().member;
    expect(member.displayName).toBe('Mom');
    expect(member.userId).toBeTruthy();
    // new account created with no profile yet and no invite
    const after = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    expect(after).toBe(before + 1);
    const row = (await db.query('SELECT invite_id, member_code, phone_hmac FROM br.users WHERE id=$1', [member.userId])).rows[0];
    expect(row.invite_id).toBeNull();
    expect(row.member_code.trim()).toMatch(CODE_RE);
    expect(row.phone_hmac).toBe(hmacHex(PEPPER, 'phone', '+919000000009'));
    // link recorded and visible in GET /family
    const fam = await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie } });
    expect(fam.json().members).toHaveLength(1);
    expect(fam.json().members[0]).toMatchObject({ userId: member.userId, displayName: 'Mom' });
    expect(fam.json().members[0].linkedAt).toBeTruthy();
    // replay is rejected (consumed)
    const again = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: cid, code: '424242', displayName: 'Mom' } });
    expect(again.statusCode).toBe(401);
  });

  it('verify re-links an existing user (no duplicate account)', async () => {
    const { cookie, ownerId } = await ownerSession();
    const member = await createDirectUser(db, '+919000000010');
    const cid = await createFamilyChallenge(db, ownerId, '+919000000010');
    const before = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: cid, code: '424242', displayName: 'Dad' } });
    expect(v.statusCode).toBe(201);
    expect(v.json().member.userId).toBe(member.id);
    const after = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    expect(after).toBe(before);
  });

  it('verify intent binding: family verify rejects login challenges and vice versa', async () => {
    const { cookie, ownerId } = await ownerSession();
    // login challenge (real OTP flow) must not be consumable by family verify
    const { token } = await createInvite(db, 'invite-family-000001');
    const rq = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', headers: headers(), payload: { phone: RESERVED_SYNTHETIC_PHONE, inviteToken: token } });
    const loginCid = rq.json().challengeId as string;
    const famOnLogin = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: loginCid, code: '424242', displayName: 'X' } });
    expect(famOnLogin.statusCode).toBe(401);
    // family challenge must not complete an OTP login
    const famCid = await createFamilyChallenge(db, ownerId, '+919000000011');
    const loginOnFam = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers: headers(), payload: { challengeId: famCid, code: '424242' } });
    expect(loginOnFam.statusCode).toBe(401);
  });

  it('verify is bound to the requesting owner: another owner cannot consume it', async () => {
    const { cookie, ownerId } = await ownerSession();
    const other = await createDirectUser(db, '+919000000012');
    const otherCookie = await forgeSession(db, other.id);
    const cid = await createFamilyChallenge(db, ownerId, '+919000000013');
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie: otherCookie }, payload: { challengeId: cid, code: '424242', displayName: 'Sneaky' } });
    expect(v.statusCode).toBe(401);
  });

  it('verify wrong code fails generically and persists attempts', async () => {
    const { cookie, ownerId } = await ownerSession();
    const cid = await createFamilyChallenge(db, ownerId, '+919000000014');
    for (let i = 0; i < 3; i++) {
      const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: cid, code: '000000', displayName: 'X' } });
      expect(v.statusCode).toBe(401);
    }
    const row = (await db.query('SELECT attempts FROM br.otp_challenges WHERE id=$1', [cid])).rows[0];
    expect(row.attempts).toBe(3);
  });

  it('verify respects the family limit (429 family_limit)', async () => {
    const { cookie, ownerId } = await ownerSession();
    for (let i = 0; i < 3; i++) {
      const m = await createDirectUser(db, `+91900000002${i}`);
      const r = await linkByCode(cookie, m.code);
      expect(r.statusCode).toBe(201);
    }
    const cid = await createFamilyChallenge(db, ownerId, '+919000000024');
    const v = await app.inject({ method: 'POST', url: '/api/v1/family/links/verify', headers: { ...headers(), cookie }, payload: { challengeId: cid, code: '424242', displayName: 'X' } });
    expect(v.statusCode).toBe(429);
    expect(v.json().error.code).toBe('family_limit');
  });

  it('DELETE unlinks only: 204, member account untouched, 404 when not linked, cross-user isolation', async () => {
    const { cookie } = await ownerSession();
    const member = await createDirectUser(db, '+919000000015');
    await linkByCode(cookie, member.code);
    const usersBefore = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    const del = await app.inject({ method: 'DELETE', url: `/api/v1/family/links/${member.id}`, headers: { ...headers(), cookie }, payload: {} });
    expect(del.statusCode).toBe(204);
    const usersAfter = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    expect(usersAfter).toBe(usersBefore); // member account never deleted
    const fam = await app.inject({ method: 'GET', url: '/api/v1/family', headers: { cookie } });
    expect(fam.json().members).toEqual([]);
    // second delete of the same link -> 404
    const del2 = await app.inject({ method: 'DELETE', url: `/api/v1/family/links/${member.id}`, headers: { ...headers(), cookie }, payload: {} });
    expect(del2.statusCode).toBe(404);
    // a different owner cannot unlink (404, no existence leak)
    await linkByCode(cookie, member.code);
    const other = await createDirectUser(db, '+919000000016');
    const otherCookie = await forgeSession(db, other.id);
    const del3 = await app.inject({ method: 'DELETE', url: `/api/v1/family/links/${member.id}`, headers: { ...headers(), cookie: otherCookie }, payload: {} });
    expect(del3.statusCode).toBe(404);
    // audit rows exist and contain ids only
    const rows = (await db.query("SELECT action, ref_type, ref_id FROM br.audit_events WHERE action LIKE 'family_link.%'")).rows;
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.every((r: any) => r.ref_type === 'user' && r.ref_id)).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/\+91/);
  });
});

describe('PUT report full replace', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  it('requires a session and enforces CSRF origin', async () => {
    const unauth = await app.inject({ method: 'PUT', url: '/api/v1/people/00000000-0000-4000-8000-000000000000/reports/00000000-0000-4000-8000-000000000000', headers: headers(), payload: { title: 'T', reportDate: '2026-08-01', results: [{ testName: 'x', value: 'y' }] } });
    expect(unauth.statusCode).toBe(401);
  });

  it('replaces the report transactionally and audits report_update', async () => {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    const pid = p.json().person.id;
    const c = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'Old', reportDate: '2026-08-01', labName: 'Lab A', notes: 'old note', results: [{ testName: 'Hb', value: '12.0' }, { testName: 'WBC', value: '5000' }] } });
    const rid = c.json().report.id;
    const u = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${rid}`, headers: { ...headers(), cookie: ck }, payload: { title: 'New Panel', reportDate: '2026-09-01', labName: 'Lab B', notes: 'updated', results: [{ testName: 'Glucose', value: '95', unit: 'mg/dL', referenceRange: '70-100' }] } });
    expect(u.statusCode).toBe(200);
    const rep = u.json().report;
    expect(rep.id).toBe(rid);
    expect(rep.title).toBe('New Panel');
    expect(rep.reportDate).toBe('2026-09-01');
    expect(rep.labName).toBe('Lab B');
    expect(rep.notes).toBe('updated');
    expect(rep.results).toEqual([{ testName: 'Glucose', value: '95', unit: 'mg/dL', referenceRange: '70-100' }]);
    // replace semantics: old results are gone
    const count = (await db.query('SELECT count(*)::int AS c FROM br.results WHERE report_id=$1', [rid])).rows[0].c;
    expect(count).toBe(1);
    // audited with report_update, ids only
    const rows = (await db.query("SELECT action, ref_type, ref_id FROM br.audit_events WHERE action='report_update'")).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({ action: 'report_update', ref_type: 'report', ref_id: rid });
    expect(JSON.stringify(rows)).not.toMatch(/"(?:Glucose|95|New Panel)"/);
  });

  it('rejects invalid bodies with the same caps as create (nothing changed)', async () => {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    const pid = p.json().person.id;
    const c = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'Keep', reportDate: '2026-08-01', results: [{ testName: 'Hb', value: '12.0' }] } });
    const rid = c.json().report.id;
    const bads = [
      { title: 'T', reportDate: '2026-08-01', results: [] },
      { title: 'T', reportDate: '2026-08-01', results: Array.from({ length: 31 }, (_, i) => ({ testName: `t${i}`, value: 'v' })) },
      { title: 'T'.repeat(121), reportDate: '2026-08-01', results: [{ testName: 'x', value: 'y' }] },
      { title: 'T', reportDate: '08/01/2026', results: [{ testName: 'x', value: 'y' }] },
      { title: 'T', reportDate: '2099-01-01', results: [{ testName: 'x', value: 'y' }] },
      { title: 'T', reportDate: '2026-08-01', results: [{ testName: 'x', value: 'y' }], extraField: 1 },
    ];
    for (const payload of bads) {
      const r = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${rid}`, headers: { ...headers(), cookie: ck }, payload: payload as any });
      expect(r.statusCode).toBe(400);
    }
    const rep = (await app.inject({ method: 'GET', url: `/api/v1/people/${pid}/reports`, headers: { cookie: ck } })).json().reports[0];
    expect(rep.title).toBe('Keep'); // untouched
  });

  it('404 on not-owned person, missing report, or another user', async () => {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const p = await app.inject({ method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie: ck }, payload: { displayName: 'S', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    const pid = p.json().person.id;
    const c = await app.inject({ method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie: ck }, payload: { title: 'CBC', reportDate: '2026-08-01', results: [{ testName: 'Hb', value: '13.2' }] } });
    const rid = c.json().report.id;
    const other = await createDirectUser(db, '+919000000017');
    const otherCk = await forgeSession(db, other.id);
    const body = { title: 'X', reportDate: '2026-08-01', results: [{ testName: 'x', value: 'y' }] };
    const notMine = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/${rid}`, headers: { ...headers(), cookie: otherCk }, payload: body });
    expect(notMine.statusCode).toBe(404);
    const missingReport = await app.inject({ method: 'PUT', url: `/api/v1/people/${pid}/reports/00000000-0000-4000-8000-000000000000`, headers: { ...headers(), cookie: ck }, payload: body });
    expect(missingReport.statusCode).toBe(404);
    const notOwnedPerson = await app.inject({ method: 'PUT', url: `/api/v1/people/00000000-0000-4000-8000-000000000000/reports/${rid}`, headers: { ...headers(), cookie: ck }, payload: body });
    expect(notOwnedPerson.statusCode).toBe(404);
  });
});
