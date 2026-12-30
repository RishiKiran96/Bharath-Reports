import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadConfig } from '../src/config.js';
import { createPglitePool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { encryptSecret, hashPassword, newTotpSecret, totpCode } from '../src/admin-crypto.js';
import { randomUUID } from 'node:crypto';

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

it('deletes feedback for admins, audits it, and leaves other feedback intact', async () => {
  const { db, app, origin, secret } = await setup();
  try {
    const { cookie, headers } = await login(app, origin, secret);
    const cookies = { '__Host-br_admin': cookie };
    const doomed = randomUUID();
    const kept = randomUUID();
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'home','suggestion','Delete me',now())", [doomed]);
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'all','problem','Keep me',now())", [kept]);

    const unauthenticated = await app.inject({ method: 'DELETE', url: `/api/v1/admin/feedback/${doomed}`, headers, payload: {} });
    expect(unauthenticated.statusCode).toBe(401);

    const deleted = await app.inject({ method: 'DELETE', url: `/api/v1/admin/feedback/${doomed}`, headers, cookies, payload: {} });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json()).toMatchObject({ deleted: true, id: doomed });
    expect((await db.query('SELECT id FROM br.product_feedback WHERE id=$1', [doomed])).rows).toEqual([]);
    expect((await db.query('SELECT id FROM br.product_feedback WHERE id=$1', [kept])).rows).toHaveLength(1);

    const audit = (await db.query("SELECT action FROM br.admin_audit_log WHERE action='feedback.delete'")).rows;
    expect(audit).toHaveLength(1);

    const missing = await app.inject({ method: 'DELETE', url: `/api/v1/admin/feedback/${randomUUID()}`, headers, cookies, payload: {} });
    expect(missing.statusCode).toBe(404);
    const again = await app.inject({ method: 'DELETE', url: `/api/v1/admin/feedback/${doomed}`, headers, cookies, payload: {} });
    expect(again.statusCode).toBe(404);
  } finally { await app.close(); await db.end(); }
});

it('optionally creates a GitHub issue only after explicit confirmation', async () => {
  const { db, app, origin, secret } = await setup({ GITHUB_TOKEN: 'test-token', GITHUB_REPO: 'owner/repo' });
  const createdIssues: Array<{ title: string; body: string }> = [];
  const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
    if (String(url).includes('api.github.com')) {
      const payload: { title: string; body: string } = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
      createdIssues.push(payload);
      return Response.json({ html_url: 'https://github.com/owner/repo/issues/7', number: 7 }, { status: 201 });
    }
    return Response.json({}, { status: 200 });
  });
  try {
    const { cookie, headers } = await login(app, origin, secret);
    const cookies = { '__Host-br_admin': cookie };
    const id = randomUUID();
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'home','problem','Synthetic issue text',now())", [id]);
    const noConfirm = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies, payload: { confirm: false } });
    expect(noConfirm.statusCode).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
    const created = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies, payload: { confirm: true } });
    expect(created.statusCode).toBe(200);
    expect(created.json().issueUrl).toBe('https://github.com/owner/repo/issues/7');
    expect(createdIssues).toHaveLength(1);
    expect(createdIssues[0].title).toBe('[Feedback] Synthetic issue text');
    expect(createdIssues[0].body).toContain('Synthetic issue text');
    const row = (await db.query('SELECT github_issue_url, github_issue_number FROM br.product_feedback WHERE id=$1', [id])).rows[0];
    expect(row).toEqual({ github_issue_url: 'https://github.com/owner/repo/issues/7', github_issue_number: 7 });
    const again = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies, payload: { confirm: true } });
    expect(again.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  } finally { fetchSpy.mockRestore(); await app.close(); await db.end(); }
});

it('manually creating an issue omits the generic placeholder summary from the posted body', async () => {
  const { db, app, origin, secret } = await setup({ GITHUB_TOKEN: 'test-token', GITHUB_REPO: 'owner/repo' });
  const createdIssues: Array<{ title: string; body: string }> = [];
  const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
    if (String(url).includes('api.github.com')) {
      const payload: { title: string; body: string } = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
      createdIssues.push(payload);
      return Response.json({ html_url: 'https://github.com/owner/repo/issues/9', number: 9 }, { status: 201 });
    }
    return Response.json({}, { status: 200 });
  });
  try {
    const { cookie, headers } = await login(app, origin, secret);
    const id = randomUUID();
    await db.query("INSERT INTO br.product_feedback(id,page,category,message,triage_summary,created_at) VALUES ($1,'all','problem','Reports page crashes every time I open it on my phone','Feedback (see sanitized body)',now())", [id]);
    const created = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/github`, headers, cookies: { '__Host-br_admin': cookie }, payload: { confirm: true } });
    expect(created.statusCode).toBe(200);
    expect(createdIssues).toHaveLength(1);
    expect(createdIssues[0].title).toBe('[Feedback] Reports page crashes every time I open it on my phone');
    expect(createdIssues[0].body).toContain('Reports page crashes every time I open it on my phone');
    expect(createdIssues[0].body).not.toContain('Summary: Feedback (see sanitized body)');
    expect(createdIssues[0].body).not.toContain('Feedback (see sanitized body)');
  } finally { fetchSpy.mockRestore(); await app.close(); await db.end(); }
});

it('configures OpenCode Go fallbacks separately from primary agent models', async () => {
  const { db, app, origin, secret } = await setup();
  try {
    const { cookie, headers } = await login(app, origin, secret);
    const cookies = { '__Host-br_admin': cookie };
    const primary = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { role: 'review', model: 'codex/gpt-6.3-astra' } });
    expect(primary.statusCode).toBe(200);
    const fallback = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { role: 'review', model: 'opencode-go/glm-5.4', fallback: true } });
    expect(fallback.statusCode).toBe(200);
    const models = await app.inject({ method: 'GET', url: '/api/v1/admin/agent-models', cookies });
    expect(models.json().defaults.review).toBe('codex/gpt-6.3-astra');
    expect(models.json().fallbacks.review).toBe('opencode-go/glm-5.4');
    const invalid = await app.inject({ method: 'PUT', url: '/api/v1/admin/agent-models/default', headers, cookies, payload: { role: 'review', model: 'codex/gpt-6.3-astra', fallback: true } });
    expect(invalid.statusCode).toBe(400);
  } finally { await app.close(); await db.end(); }
});
