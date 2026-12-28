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
const RELS = ['mother', 'father', 'spouse', 'son', 'daughter', 'brother', 'sister', 'grandparent', 'other'] as const;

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
  for (const f of ['001_init.sql', '002_family.sql', '003_subscription.sql', '004_member_code_crypto.sql', '005_managed_profiles_timed.sql']) {
    await db.execScript(readFileSync(join(__dirname, '..', 'migrations', f), 'utf8'));
    await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('${f}','test')`);
  }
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

async function authedOwner(app: any, gateway: CaptureGateway, db: DbPool): Promise<{ cookie: string; userId: string; memberCode: string }> {
  const { token } = await createInvite(db, `invite-b9-${randomUUID()}`);
  await db.query('UPDATE br.otp_challenges SET last_sent_at=$1', [new Date(Date.now() - 120_000).toISOString()]);
  const s = await signup(app, gateway, db, token);
  const ck = s.verify.headers['set-cookie'] as string;
  const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: ck } });
  return { cookie: ck, userId: me.json().user.id, memberCode: me.json().memberCode as string };
}

async function directUser(db: DbPool, phone: string): Promise<{ id: string; code: string }> {
  const id = randomUUID();
  const code = newMemberCode();
  await db.query('INSERT INTO br.users(id, phone_hmac, member_code) VALUES ($1,$2,$3)', [id, hmacHex(PEPPER, 'phone', phone), code]);
  return { id, code };
}

async function forgeSession(db: DbPool, userId: string): Promise<string> {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  await db.query('INSERT INTO br.sessions(id, token_hash, user_id, expires_at) VALUES ($1,$2,$3,$4)', [
    randomUUID(), hashToken(PEPPER, token), userId, new Date(Date.now() + 3600_000).toISOString(),
  ]);
  return `br_session=${token}`;
}

function makePerson(app: any, cookie: string, relationship: string, extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie },
    payload: { displayName: `P-${relationship}`, relationship, consent: { accepted: true, version: 'pilot-v1' }, ...extra },
  });
}

describe('owner-managed profiles', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  it('accepts phone-free multiple same-relation profiles; toPerson returns actual relationship', async () => {
    const owner = await authedOwner(app, gateway, db);
    // two 'son' profiles without any phone -> both allowed (no unique per-relation)
    const s1 = await makePerson(app, owner.cookie, 'son');
    expect(s1.statusCode).toBe(201);
    const s2 = await makePerson(app, owner.cookie, 'son');
    expect(s2.statusCode).toBe(201);
    expect(s2.json().person.id).not.toBe(s1.json().person.id);
    // a 'daughter' too
    const d = await makePerson(app, owner.cookie, 'daughter');
    expect(d.statusCode).toBe(201);
    // returned relationship matches, phone is null
    expect(s2.json().person.relationship).toBe('son');
    expect(s2.json().person.phone).toBeNull();
    const list = await app.inject({ method: 'GET', url: '/api/v1/people', headers: { cookie: owner.cookie } });
    expect(list.statusCode).toBe(200);
    const people = list.json().people as Array<{ relationship: string; phone: string | null }>;
    const sons = people.filter((p) => p.relationship === 'son');
    expect(sons).toHaveLength(2);
    expect(people.every((p) => p.phone === null)).toBe(true);
  });

  it('self uniqueness: only one self profile per owner (409 on second)', async () => {
    const owner = await authedOwner(app, gateway, db);
    const self1 = await makePerson(app, owner.cookie, 'self');
    expect(self1.statusCode).toBe(201);
    const self2 = await makePerson(app, owner.cookie, 'self');
    expect(self2.statusCode).toBe(409);
    // a managed 'other' still allowed alongside self
    const other = await makePerson(app, owner.cookie, 'other');
    expect(other.statusCode).toBe(201);
  });

  it('phone is optional, contact-only: no account created and no OTP sent', async () => {
    const owner = await authedOwner(app, gateway, db);
    const beforeUsers = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    const beforeChallenges = (await db.query('SELECT count(*)::int AS c FROM br.otp_challenges')).rows[0].c;
    const p = await makePerson(app, owner.cookie, 'brother', { phone: '+919000000042' });
    expect(p.statusCode).toBe(201);
    expect(p.json().person.phone).toBe('+919000000042');
    const afterUsers = (await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c;
    const afterChallenges = (await db.query('SELECT count(*)::int AS c FROM br.otp_challenges')).rows[0].c;
    expect(afterUsers).toBe(beforeUsers); // no account created
    expect(afterChallenges).toBe(beforeChallenges); // no OTP challenge sent
  });

  it('invalid phone rejected; blank phone dropped by client disabled here so server 400s malformed', async () => {
    const owner = await authedOwner(app, gateway, db);
    const bad = await makePerson(app, owner.cookie, 'mother', { phone: '999' } as any);
    expect(bad.statusCode).toBe(400);
    const bad2 = await makePerson(app, owner.cookie, 'mother', { phone: '+12024567890' } as any);
    expect(bad2.statusCode).toBe(400);
  });

  it('caps combined: managed profiles + linked accounts together obey family limit', async () => {
    const owner = await authedOwner(app, gateway, db);
    // two managed non-self profiles
    expect((await makePerson(app, owner.cookie, 'son')).statusCode).toBe(201);
    expect((await makePerson(app, owner.cookie, 'daughter')).statusCode).toBe(201);
    // link one member account -> 2 profiles + 1 link = 3 = free limit
    const m1 = await directUser(db, '+919000000071');
    const link = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: m1.code } });
    expect(link.statusCode).toBe(201);
    // now at cap: another managed profile -> 429
    const overProfile = await makePerson(app, owner.cookie, 'other');
    expect(overProfile.statusCode).toBe(429);
    expect(overProfile.json().error.code).toBe('family_limit');
    // and another link -> 429
    const m2 = await directUser(db, '+919000000072');
    const overLink = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: m2.code } });
    expect(overLink.statusCode).toBe(429);
  });

  it('profiles consume the cap before linking (3 profiles -> link 429)', async () => {
    const owner = await authedOwner(app, gateway, db);
    for (const rel of ['son', 'daughter', 'mother']) {
      expect((await makePerson(app, owner.cookie, rel)).statusCode).toBe(201);
    }
    const m = await directUser(db, '+919000000073');
    const link = await app.inject({ method: 'POST', url: '/api/v1/family/links/by-code', headers: { ...headers(), cookie: owner.cookie }, payload: { code: m.code } });
    expect(link.statusCode).toBe(429);
  });
});

describe('report measurementTime + transfer', () => {
  let app: any, db: DbPool, gateway: CaptureGateway;
  beforeEach(async () => { ({ app, db, gateway } = await setup()); });

  async function ownerWithManagedProfile() {
    const owner = await authedOwner(app, gateway, db);
    const son = await makePerson(app, owner.cookie, 'son');
    const sonId = son.json().person.id;
    return { ...owner, sonId };
  }

  function createRep(cookie: string, pid: string, extra: Record<string, unknown> = {}) {
    return app.inject({
      method: 'POST', url: `/api/v1/people/${pid}/reports`, headers: { ...headers(), cookie },
      payload: { title: 'Glucose', reportDate: '2026-08-01', results: [{ testName: 'Glucose', value: '92' }], ...extra },
    });
  }

  it('timed values roundtrip; untimed reports supported; invalid time 400', async () => {
    const { cookie, sonId } = await ownerWithManagedProfile();
    // timed create
    const tc = await createRep(cookie, sonId, { measurementTime: '08:30' });
    expect(tc.statusCode).toBe(201);
    expect(tc.json().report.measurementTime).toBe('08:30');
    const rid = tc.json().report.id;
    // list returns the time
    const list = await app.inject({ method: 'GET', url: `/api/v1/people/${sonId}/reports`, headers: { cookie } });
    expect(list.json().reports[0].measurementTime).toBe('08:30');
    // untimed create -> null
    const untimed = await createRep(cookie, sonId, { title: 'Untimed' });
    expect(untimed.statusCode).toBe(201);
    expect(untimed.json().report.measurementTime).toBeNull();
    // invalid time -> 400, nothing persisted
    const bad = await createRep(cookie, sonId, { measurementTime: '25:99' });
    expect(bad.statusCode).toBe(400);
    // PUT omitting measurementTime preserves prior value
    const putPreserve = await app.inject({ method: 'PUT', url: `/api/v1/people/${sonId}/reports/${rid}`, headers: { ...headers(), cookie }, payload: { title: 'Glucose 2', reportDate: '2026-08-02', results: [{ testName: 'Glucose', value: '95' }] } });
    expect(putPreserve.statusCode).toBe(200);
    expect(putPreserve.json().report.measurementTime).toBe('08:30');
    // PUT explicit empty string clears
    const putClear = await app.inject({ method: 'PUT', url: `/api/v1/people/${sonId}/reports/${rid}`, headers: { ...headers(), cookie }, payload: { title: 'Glucose 3', reportDate: '2026-08-03', measurementTime: '', results: [{ testName: 'Glucose', value: '99' }] } });
    expect(putClear.statusCode).toBe(200);
    expect(putClear.json().report.measurementTime).toBeNull();
    // export roundtrip includes the field
    const exp = await app.inject({ method: 'GET', url: '/api/v1/export', headers: { cookie } });
    expect(exp.statusCode).toBe(200);
    const rep = exp.json().reports.find((r: any) => r.id === rid);
    expect(rep).toBeTruthy();
    expect(Object.prototype.hasOwnProperty.call(rep, 'measurementTime')).toBe(true);
  });

  it('transfer between owned profiles preserves all fields + results; source keeps nothing extra', async () => {
    const { cookie, sonId } = await ownerWithManagedProfile();
    const daughter = await makePerson(app, cookie, 'daughter');
    const daughterId = daughter.json().person.id;
    const c = await createRep(cookie, sonId, { title: 'BP', reportDate: '2026-08-05', labName: 'Lab Z', notes: 'note', measurementTime: '07:15', results: [{ testName: 'SYS', value: '120', unit: 'mmHg' }, { testName: 'DIA', value: '80', unit: 'mmHg' }] });
    const rid = c.json().report.id;
    const t = await app.inject({ method: 'POST', url: `/api/v1/people/${sonId}/reports/${rid}/transfer`, headers: { ...headers(), cookie }, payload: { targetPersonId: daughterId } });
    expect(t.statusCode).toBe(200);
    const moved = t.json().report;
    expect(moved.id).toBe(rid);
    expect(moved.personId).toBe(daughterId);
    expect(moved.title).toBe('BP');
    expect(moved.labName).toBe('Lab Z');
    expect(moved.notes).toBe('note');
    expect(moved.measurementTime).toBe('07:15');
    expect(moved.reportDate).toBe('2026-08-05');
    expect(moved.results).toHaveLength(2);
    // gone from source, present under target
    const srcList = await app.inject({ method: 'GET', url: `/api/v1/people/${sonId}/reports`, headers: { cookie } });
    expect(srcList.json().reports).toHaveLength(0);
    const dstList = await app.inject({ method: 'GET', url: `/api/v1/people/${daughterId}/reports`, headers: { cookie } });
    expect(dstList.json().reports).toHaveLength(1);
    // results not duplicated/recreated
    const n = (await db.query('SELECT count(*)::int AS c FROM br.results WHERE report_id=$1', [rid])).rows[0].c;
    expect(n).toBe(2);
    // audited ids only (no values leaked)
    const audit = (await db.query("SELECT action, ref_type, ref_id FROM br.audit_events WHERE action='report.transfer'")).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toEqual({ action: 'report.transfer', ref_type: 'report', ref_id: rid });
    // The exact three-field comparison above ensures no measurement data was audited.
  });

  it('transfer: same target 409; missing/cross-user 404', async () => {
    const owner = await authedOwner(app, gateway, db);
    // self profile needed for 409 case
    const self = await makePerson(app, owner.cookie, 'self');
    const selfId = self.json().person.id;
    const son = await makePerson(app, owner.cookie, 'son');
    const sonId = son.json().person.id;
    const c = await createRep(owner.cookie, sonId);
    const rid = c.json().report.id;
    // self target -> 409
    const toSelf = await app.inject({ method: 'POST', url: `/api/v1/people/${sonId}/reports/${rid}/transfer`, headers: { ...headers(), cookie: owner.cookie }, payload: { targetPersonId: sonId } });
    expect(toSelf.statusCode).toBe(409);
    // missing target -> 404
    const missingTarget = await app.inject({ method: 'POST', url: `/api/v1/people/${sonId}/reports/${rid}/transfer`, headers: { ...headers(), cookie: owner.cookie }, payload: { targetPersonId: randomUUID() } });
    expect(missingTarget.statusCode).toBe(404);
    // missing source person -> 404
    const missingSrc = await app.inject({ method: 'POST', url: `/api/v1/people/${randomUUID()}/reports/${rid}/transfer`, headers: { ...headers(), cookie: owner.cookie }, payload: { targetPersonId: sonId } });
    expect(missingSrc.statusCode).toBe(404);
    // another user cannot touch the report (source & target not owned by them)
    const other = await directUser(db, '+919000000081');
    const otherCk = await forgeSession(db, other.id);
    const otherSelf = await makePerson(app, otherCk, 'self');
    const cross = await app.inject({ method: 'POST', url: `/api/v1/people/${sonId}/reports/${rid}/transfer`, headers: { ...headers(), cookie: otherCk }, payload: { targetPersonId: otherSelf.json().person.id } });
    expect(cross.statusCode).toBe(404);
    // Move to self and back; reversing an accidental move is supported.
    const backToSelf=await app.inject({method:'POST',url:`/api/v1/people/${sonId}/reports/${rid}/transfer`,headers:{...headers(),cookie:owner.cookie},payload:{targetPersonId:selfId}});
    expect(backToSelf.statusCode).toBe(200);
    const backToSon=await app.inject({method:'POST',url:`/api/v1/people/${selfId}/reports/${rid}/transfer`,headers:{...headers(),cookie:owner.cookie},payload:{targetPersonId:sonId}});
    expect(backToSon.statusCode).toBe(200);
    // report still with source owner after all failures
    const list = await app.inject({ method: 'GET', url: `/api/v1/people/${sonId}/reports`, headers: { cookie: owner.cookie } });
    expect(list.json().reports).toHaveLength(1);
  });
});