import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadConfig } from '../src/config.js';
import { createPglitePool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { encryptSecret, hashPassword, newTotpSecret, totpCode } from '../src/admin-crypto.js';
import { hmacHex } from '../src/crypto.js';
import { createVerify, generateKeyPairSync, randomUUID } from 'node:crypto';

async function setup(extraEnv: Record<string, string> = {}) {
  const db = await createPglitePool();
  const origin = 'https://example.test';
  const config = loadConfig({
    DATABASE_URL: 'test', APP_ORIGIN: origin, NODE_ENV: 'production',
    SESSION_PEPPER: 'synthetic-test-pepper-at-least-32-chars',
    ADMIN_ENCRYPTION_KEY: 'admin-test-encryption-key-at-least-32-chars',
    ...extraEnv,
  });
  const dir = join(__dirname, '..', 'migrations');
  for (const file of readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()) {
    await db.execScript(readFileSync(join(dir, file), 'utf8'));
  }
  const secret = newTotpSecret();
  const adminId = randomUUID();
  await db.query('INSERT INTO br.admin_users(id,username,password_hash,totp_secret_enc) VALUES ($1,$2,$3,$4)', [
    adminId, 'admin', hashPassword('correct horse battery staple'), encryptSecret(secret, config.adminEncryptionKey!),
  ]);
  const app = await buildApp({ config, db });
  return { db, app, origin, secret, adminId };
}

async function login(app: FastifyInstance, origin: string, secret: string) {
  const headers = { origin, 'content-type': 'application/json' };
  const first = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/login', headers, payload: { username: 'admin', password: 'correct horse battery staple' } });
  expect(first.statusCode).toBe(202);
  const pending = first.cookies.find((c) => c.name === '__Host-br_admin_mfa');
  expect(pending).toBeTruthy();
  const step = Math.floor(Date.now() / 30_000);
  const second = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/mfa', headers, cookies: { [pending!.name]: pending!.value }, payload: { code: totpCode(secret, step) } });
  expect(second.statusCode).toBe(200);
  const cookie = second.cookies.find((c) => c.name === '__Host-br_admin');
  expect(cookie).toBeTruthy();
  return { cookie: cookie!.value, headers };
}

it('requires admin auth, completes password + TOTP, and enforces authorization', async () => {
  const { db, app, origin, secret } = await setup();
  try {
    const headers = { origin, 'content-type': 'application/json' };
    const anon = await app.inject({ method: 'GET', url: '/api/v1/admin/overview' });
    expect(anon.statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/session' })).statusCode).toBe(401);

    const bad = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/login', headers, payload: { username: 'admin', password: 'wrong password' } });
    expect(bad.statusCode).toBe(401);
    const failed = (await db.query("SELECT kind FROM br.security_events WHERE kind='admin_login_failed'")).rows;
    expect(failed).toHaveLength(1);

    const loginRes = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/login', headers, payload: { username: 'admin', password: 'correct horse battery staple' } });
    expect(loginRes.statusCode).toBe(202);
    const pending = loginRes.cookies.find((c) => c.name === '__Host-br_admin_mfa');
    expect(pending?.httpOnly).toBe(true);
    expect(pending?.secure).toBe(true);

    const wrongMfa = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/mfa', headers, cookies: { [pending!.name]: pending!.value }, payload: { code: '000000' } });
    expect(wrongMfa.statusCode).toBe(401);
    const step = Math.floor(Date.now() / 30_000);
    const goodMfa = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/mfa', headers, cookies: { [pending!.name]: pending!.value }, payload: { code: totpCode(secret, step) } });
    expect(goodMfa.statusCode).toBe(200);
    const cookie = goodMfa.cookies.find((c) => c.name === '__Host-br_admin');
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.secure).toBe(true);
    const session = await app.inject({ method: 'GET', url: '/api/v1/admin/session', cookies: { [cookie!.name]: cookie!.value } });
    expect(session.json()).toEqual({ admin: { username: 'admin' } });
    // Replaying the same TOTP step is rejected.
    const replay = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/login', headers, payload: { username: 'admin', password: 'correct horse battery staple' } });
    const pending2 = replay.cookies.find((c) => c.name === '__Host-br_admin_mfa')!;
    await db.query("UPDATE br.admin_login_challenges SET created_at=now() WHERE token_hash IS NOT NULL");
    const reuse = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/mfa', headers, cookies: { [pending2.name]: pending2.value }, payload: { code: totpCode(secret, step) } });
    expect(reuse.statusCode).toBe(401);
  } finally { await app.close(); await db.end(); }
});

it('lists, filters and updates feedback, exports CSV and records admin audit', async () => {
  const { db, app, origin, secret, adminId } = await setup();
  try {
    const { cookie, headers } = await login(app, origin, secret);
    const cookies = { '__Host-br_admin': cookie };
    const userRes = await db.query("INSERT INTO br.users(id,member_code,google_subject_hmac,created_at) VALUES ($1,'TESTCODE',$2,now()) RETURNING id", [randomUUID(), 'subject-hash']);
    const userId = String(userRes.rows[0].id);
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at,user_id) VALUES ($1,'home','suggestion','=HYPERLINK test feedback',now(),$2)", [randomUUID(), userId]);
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'all','problem','Second anonymous',now() - interval '1 day')", [randomUUID()]);

    const list = await app.inject({ method: 'GET', url: '/api/v1/admin/feedback?status=new&q=feedback', cookies });
    expect(list.statusCode).toBe(200);
    expect(list.json().total).toBe(1);
    expect(list.json().unreadCount).toBe(2);
    const item = list.json().items[0];
    expect(item.user).toMatchObject({ id: userId, authMethod: 'google', plan: 'free' });
    expect(item.message).toContain('test feedback');

    const patch = await app.inject({ method: 'PATCH', url: `/api/v1/admin/feedback/${item.id}`, headers, cookies, payload: { status: 'planned', priority: 'high', notes: 'Admin private note', read: true } });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().item).toMatchObject({ status: 'planned', priority: 'high', notes: 'Admin private note' });
    expect(patch.json().item.readAt).toBeTruthy();

    // Persisted in the existing feedback table.
    const row = (await db.query('SELECT status, priority, admin_notes, read_at FROM br.product_feedback WHERE id=$1', [item.id])).rows[0];
    expect(row).toMatchObject({ status: 'planned', priority: 'high', admin_notes: 'Admin private note' });
    expect(row.read_at).toBeTruthy();

    const unread = await app.inject({ method: 'GET', url: '/api/v1/admin/feedback', cookies });
    expect(unread.json().unreadCount).toBe(1);

    const csv = await app.inject({ method: 'GET', url: '/api/v1/admin/feedback/export.csv', cookies });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['cache-control']).toBe('private, no-store');
    expect(csv.body).toContain("'=HYPERLINK test feedback");

    const audit = (await db.query("SELECT action, admin_id FROM br.admin_audit_log ORDER BY created_at")).rows;
    expect(audit.some((r) => r.action === 'admin.login' && r.admin_id === adminId)).toBe(true);
    expect(audit.some((r) => r.action === 'feedback.update')).toBe(true);
    expect(audit.some((r) => r.action === 'feedback.export')).toBe(true);

    // Wrong Origin is rejected and logged as a security event.
    const csrf = await app.inject({ method: 'PATCH', url: `/api/v1/admin/feedback/${item.id}`, headers: { ...headers, origin: 'https://evil.test' }, cookies, payload: { read: false } });
    expect(csrf.statusCode).toBe(401);
    const csrfEvents = (await db.query("SELECT severity FROM br.security_events WHERE kind='csrf_rejected'")).rows;
    expect(csrfEvents).toEqual([{ severity: 'critical' }]);

    const overview = await app.inject({ method: 'GET', url: '/api/v1/admin/overview?range=7d', cookies });
    expect(overview.statusCode).toBe(200);
    expect(overview.json().feedback.unread).toBe(1);
    expect(overview.json().users.total).toBe(1);

    const security = await app.inject({ method: 'GET', url: '/api/v1/admin/security?range=7d', cookies });
    expect(security.statusCode).toBe(200);
    expect(security.json().suspicious.total).toBe(1);
    expect(security.json().adminActivity.some((e: { action: string }) => e.action === 'feedback.update')).toBe(true);

    const logout = await app.inject({ method: 'POST', url: '/api/v1/admin/auth/logout', headers, cookies, payload: {} });
    expect(logout.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/session', cookies })).statusCode).toBe(401);
  } finally { await app.close(); await db.end(); }
});

it('lists users without identity values, HMAC-looks-up email/phone with audit, and groups visitors by IP hint', async () => {
  const { db, app, origin, secret } = await setup();
  const pepper = 'synthetic-test-pepper-at-least-32-chars';
  try {
    const googleId = randomUUID(); const emailId = randomUUID(); const phoneId = randomUUID();
    await db.query("INSERT INTO br.users(id,member_code,google_subject_hmac) VALUES ($1,'GOOGCODE','subject-hash')", [googleId]);
    await db.query("INSERT INTO br.users(id,member_code,email_hmac) VALUES ($1,'EMALCODE',$2)", [emailId, hmacHex(pepper, 'email', 'person@example.test')]);
    await db.query("INSERT INTO br.users(id,member_code,phone_hmac) VALUES ($1,'PHONCODE',$2)", [phoneId, hmacHex(pepper, 'phone', '+919876543210')]);
    const personId = randomUUID();
    await db.query("INSERT INTO br.persons(id,owner_user_id,display_name) VALUES ($1,$2,'Synthetic Person')", [personId, emailId]);
    await db.query("INSERT INTO br.reports(id,person_id,title,report_date) VALUES ($1,$2,'Synthetic report','2026-01-15')", [randomUUID(), personId]);
    await db.query("INSERT INTO br.sessions(id,token_hash,user_id,expires_at) VALUES ($1,'session-hash',$2,now() + interval '1 day')", [randomUUID(), emailId]);
    const ipHmac = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    await db.query("INSERT INTO br.security_events(id,kind,severity,ip_hmac,user_id) VALUES ($1,'user_auth_failed','warning',$2,$3)", [randomUUID(), ipHmac, emailId]);
    await db.query("INSERT INTO br.security_events(id,kind,severity,ip_hmac) VALUES ($1,'rate_limited','warning',$2)", [randomUUID(), ipHmac]);

    expect((await app.inject({ method: 'GET', url: '/api/v1/admin/users' })).statusCode).toBe(401);

    const { cookie } = await login(app, origin, secret);
    const cookies = { '__Host-br_admin': cookie };

    const list = await app.inject({ method: 'GET', url: '/api/v1/admin/users', cookies });
    expect(list.statusCode).toBe(200);
    expect(list.json().total).toBe(3);
    const emailUser = list.json().items.find((u: { id: string }) => u.id === emailId);
    expect(emailUser).toMatchObject({ memberCode: 'EMALCODE', authMethod: 'email', plan: 'free', personsCount: 1, reportsCount: 1, sessionsCount: 1 });
    expect(emailUser.lastLoginAt).toBeTruthy();
    // Plaintext identities and their HMACs are never exposed.
    expect(list.body).not.toContain('person@example.test');
    expect(list.body).not.toContain('+919876543210');
    expect(list.body).not.toContain(hmacHex(pepper, 'email', 'person@example.test'));

    const byAuth = await app.inject({ method: 'GET', url: '/api/v1/admin/users?auth=email', cookies });
    expect(byAuth.json().total).toBe(1);
    expect(byAuth.json().items[0].id).toBe(emailId);

    const byCode = await app.inject({ method: 'GET', url: '/api/v1/admin/users?q=emalcode', cookies });
    expect(byCode.json().total).toBe(1);
    expect(byCode.json().items[0].id).toBe(emailId);

    // Email lookup is case-insensitive, display-free and audit-logged.
    const byEmail = await app.inject({ method: 'GET', url: '/api/v1/admin/users?q=PERSON%40example.test', cookies });
    expect(byEmail.json().total).toBe(1);
    expect(byEmail.json().items[0].id).toBe(emailId);
    expect(byEmail.body).not.toContain('person@example.test');

    const byPhone = await app.inject({ method: 'GET', url: '/api/v1/admin/users?q=9876543210', cookies });
    expect(byPhone.json().total).toBe(1);
    expect(byPhone.json().items[0].id).toBe(phoneId);

    const missing = await app.inject({ method: 'GET', url: '/api/v1/admin/users?q=nobody%40example.test', cookies });
    expect(missing.json().total).toBe(0);

    const lookups = (await db.query("SELECT target_id, metadata FROM br.admin_audit_log WHERE action='users.lookup' ORDER BY created_at")).rows;
    expect(lookups).toHaveLength(3);
    expect(JSON.stringify(lookups)).not.toContain('example.test');
    expect(JSON.stringify(lookups)).not.toContain('9876543210');
    expect(JSON.stringify(lookups)).toContain('"match":"email"');
    expect(JSON.stringify(lookups)).toContain('"match":"phone"');
    expect(JSON.stringify(lookups)).toContain('"found":false');

    const security = await app.inject({ method: 'GET', url: '/api/v1/admin/security?range=7d', cookies });
    expect(security.statusCode).toBe(200);
    const visitor = security.json().visitors.find((v: { ipHint: string }) => v.ipHint === 'abcdef01');
    expect(visitor).toMatchObject({ events: 2, kinds: 2, users: 1 });
    expect(security.body).not.toContain(ipHmac);
  } finally { await app.close(); await db.end(); }
});

it('mints a GitHub App installation token when app env is configured', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const tmpDir = mkdtempSync(join(tmpdir(), 'br-ghapp-'));
  const keyPath = join(tmpDir, 'key.pem');
  writeFileSync(keyPath, pem, { mode: 0o600 });
  const calls: Array<{ url: string; authorization: string }> = [];
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: unknown, init?: unknown) => {
    const url = String(input);
    const headers = (init as { headers?: Record<string, string> } | undefined)?.headers ?? {};
    calls.push({ url, authorization: headers.Authorization ?? headers.authorization ?? '' });
    if (url.includes('/access_tokens')) {
      return { ok: true, json: async () => ({ token: 'ghs_app_test', expires_at: new Date(Date.now() + 3600_000).toISOString() }) } as Response;
    }
    return { ok: true, json: async () => ({ html_url: 'https://github.com/owner/repo/issues/9', number: 9 }) } as Response;
  });
  const { db, app, origin, secret } = await setup({
    GITHUB_APP_ID: '4242', GITHUB_APP_INSTALLATION_ID: '777',
    GITHUB_APP_PRIVATE_KEY_PATH: keyPath, GITHUB_REPO: 'owner/repo',
  });
  try {
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'home','problem','Synthetic app-token issue',now())", [randomUUID()]);
    const id = (await db.query('SELECT id FROM br.product_feedback LIMIT 1')).rows[0].id as string;
    const { cookie } = await login(app, origin, secret);
    const created = await app.inject({
      method: 'POST', url: `/api/v1/admin/feedback/${id}/github`,
      headers: { origin, 'x-csrf-token': 'x' }, cookies: { '__Host-br_admin': cookie },
      payload: { confirm: true },
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().issueUrl).toBe('https://github.com/owner/repo/issues/9');
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe('https://api.github.com/app/installations/777/access_tokens');
    // JWT: iss is the app id and the RS256 signature verifies with our public key.
    const jwt = calls[0].authorization.replace('Bearer ', '');
    const [h, p, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(p, 'base64url').toString('utf8')).iss).toBe('4242');
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${h}.${p}`);
    expect(verifier.verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true);
    expect(calls[1].authorization).toBe('Bearer ghs_app_test');
  } finally {
    fetchSpy.mockRestore();
    await app.close(); await db.end();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

it('optionally creates a GitHub issue only after explicit confirmation', async () => {
  const { db, app, origin, secret } = await setup({ GITHUB_TOKEN: 'test-token', GITHUB_REPO: 'owner/repo' });
  const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (url) => {
    if (String(url).includes('api.github.com')) {
      return Response.json({ html_url: 'https://github.com/owner/repo/issues/7', number: 7 }, { status: 201 });
    }
    return Response.json({}, { status: 200 });
  });
  try {
    const { cookie, headers } = await login(app, origin, secret);
    const cookies = { '__Host-br_admin': cookie };
    const id = randomUUID();
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'home','problem','Broken login, contact person@example.test or +919876543210, see https://example.test/x?token=secret123 ref 123e4567-e89b-12d3-a456-426614174000',now())", [id]);
    const modelsRes = await app.inject({ method: 'GET', url: '/api/v1/admin/agent-models', cookies });
    expect(modelsRes.statusCode).toBe(200);
    expect(modelsRes.json().defaultModel).toBe('opencode-go/muse-ember-1.1');
    expect(modelsRes.json().defaults).toEqual({
      implementation: 'opencode-go/muse-ember-1.1',
      review: 'codex/gpt-6.2-sol',
      orchestration: 'codex/gpt-6.2-sol',
    });
    const modelIds = (modelsRes.json().models as Array<{ id: string }>).map((m) => m.id);
    expect(modelIds).toContain('opencode-go/deepseek-v4.1-flash');
    expect(modelIds).toContain('codex/gpt-6.2-sol');
    const setDefault = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { model: 'deepseek-v4.1-flash' } });
    expect(setDefault.statusCode).toBe(200);
    expect(setDefault.json().defaultModel).toBe('opencode-go/deepseek-v4.1-flash');
    const setReview = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { role: 'review', model: 'codex/gpt-6.3-astra' } });
    expect(setReview.statusCode).toBe(200);
    expect(setReview.json().defaults.review).toBe('codex/gpt-6.3-astra');
    const setFallback = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { role: 'review', model: 'opencode-go/glm-5.4', fallback: true } });
    expect(setFallback.statusCode).toBe(200);
    const updatedCatalogue = await app.inject({ method: 'GET', url: '/api/v1/admin/agent-models', cookies });
    expect(updatedCatalogue.json().fallbacks.review).toBe('opencode-go/glm-5.4');
    expect(updatedCatalogue.json().defaults.review).toBe('codex/gpt-6.3-astra');
    const invalidFallback = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { role: 'review', model: 'codex/gpt-6.3-astra', fallback: true } });
    expect(invalidFallback.statusCode).toBe(400);
    const badDefault = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { model: 'evil-model' } });
    expect(badDefault.statusCode).toBe(400);
    const badRoute = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { model: 'codex/deepseek-v4.1-flash' } });
    expect(badRoute.statusCode).toBe(400);
    const badItem = await app.inject({ method: 'PATCH', url: `/api/v1/admin/feedback/${id}`, headers, cookies, payload: { agentModel: 'evil-model' } });
    expect(badItem.statusCode).toBe(400);
    const setItem = await app.inject({ method: 'PATCH', url: `/api/v1/admin/feedback/${id}`, headers, cookies, payload: { agentModel: 'codex/gpt-6.2-sol' } });
    expect(setItem.statusCode).toBe(200);
    expect(setItem.json().item.agentModel).toBe('codex/gpt-6.2-sol');
    const noConfirm = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies, payload: { confirm: false } });
    expect(noConfirm.statusCode).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    const created = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies, payload: { confirm: true } });
    expect(created.statusCode).toBe(200);
    expect(created.json().issueUrl).toBe('https://github.com/owner/repo/issues/7');
    // Public issue body is deterministically sanitized: no email/phone/link/id/secret.
    const init = fetchSpy.mock.calls[0]?.[1];
    const sentBodyText = typeof init?.body === 'string' ? init.body : '';
    const sent = JSON.parse(sentBodyText) as { title: string; body: string };
    expect(sent.body).not.toContain('person@example.test');
    expect(sent.body).not.toContain('9876543210');
    expect(sent.body).not.toContain('secret123');
    expect(sent.body).not.toContain('123e4567-e89b');
    expect(sent.body).toContain('[redacted-email]');
    expect(sent.body).toContain('[redacted-phone]');
    expect(sent.body).toContain('Broken login');
    expect(sent.body).toContain('Agent model: codex/gpt-6.2-sol');
    expect(sent.body).toContain('Review model: codex/gpt-6.3-astra');
    expect(sent.body).toContain('Orchestration model: codex/gpt-6.2-sol');
    const row = (await db.query('SELECT github_issue_url, github_issue_number FROM br.product_feedback WHERE id=$1', [id])).rows[0];
    expect(row).toEqual({ github_issue_url: 'https://github.com/owner/repo/issues/7', github_issue_number: 7 });
    const again = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies, payload: { confirm: true } });
    expect(again.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  } finally { fetchSpy.mockRestore(); await app.close(); await db.end(); }
});
