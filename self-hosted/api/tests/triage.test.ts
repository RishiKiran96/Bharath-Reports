import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadConfig, type AppConfig } from '../src/config.js';
import { createPglitePool, type DbPool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { encryptSecret, hashPassword, newTotpSecret, totpCode } from '../src/admin-crypto.js';
import { randomUUID } from 'node:crypto';
import { flushBatchedFeedback, processNextFeedback } from '../src/triage.js';

async function setup(extraEnv: Record<string, string> = {}): Promise<{
  db: DbPool; config: AppConfig; app: FastifyInstance; origin: string; secret: string;
}> {
  const db = await createPglitePool();
  const origin = 'https://example.test';
  const config = loadConfig({
    DATABASE_URL: 'test', APP_ORIGIN: origin, NODE_ENV: 'production',
    SESSION_PEPPER: 'synthetic-test-pepper-at-least-32-chars',
    ADMIN_ENCRYPTION_KEY: 'admin-test-encryption-key-at-least-32-chars',
    OPENCODE_GO_API_KEY: 'test-opencode-key',
    GITHUB_TOKEN: 'test-token',
    GITHUB_REPO: 'owner/repo',
    ...extraEnv,
  });
  const dir = join(__dirname, '..', 'migrations');
  for (const file of readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()) {
    await db.execScript(readFileSync(join(dir, file), 'utf8'));
  }
  const secret = newTotpSecret();
  await db.query('INSERT INTO br.admin_users(id,username,password_hash,totp_secret_enc) VALUES ($1,$2,$3,$4)', [
    randomUUID(), 'admin', hashPassword('correct horse battery staple'), encryptSecret(secret, config.adminEncryptionKey!),
  ]);
  const app = await buildApp({ config, db });
  return { db, config, app, origin, secret };
}

interface MockClassification {
  category: string; severity: string; confidence: number;
  duplicate_of_issue_number: number | null; summary: string;
}

function mockFetch(classifier: (userContent: string) => MockClassification | 'http500') {
  const calls = { classifier: 0, issues: [] as Array<{ title: string; body: string; labels: string[] }> };
  let nextIssue = 101;
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: unknown, init?: unknown) => {
    const url = String(input);
    const initObj = init as { body?: string } | undefined;
    if (url.includes('/chat/completions')) {
      calls.classifier += 1;
      const payload = JSON.parse(initObj?.body ?? '{}') as { messages: Array<{ content: string }> };
      const verdict = classifier(payload.messages[1]?.content ?? '');
      if (verdict === 'http500') return { ok: false, status: 500, json: async () => ({}) } as Response;
      return {
        ok: true, status: 200,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(verdict) } }] }),
      } as Response;
    }
    if (url.includes('/repos/owner/repo/issues')) {
      const body = JSON.parse(initObj?.body ?? '{}') as { title: string; body: string; labels: string[] };
      calls.issues.push(body);
      const number = nextIssue++;
      return { ok: true, status: 201, json: async () => ({ html_url: `https://github.com/owner/repo/issues/${number}`, number }) } as Response;
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response;
  });
  return { calls, spy };
}

async function insertFeedback(db: DbPool, message: string, createdAtIso?: string): Promise<string> {
  const id = randomUUID();
  if (createdAtIso) {
    await db.query(
      "INSERT INTO br.product_feedback(id,page,category,message,created_at) VALUES ($1,'home','problem',$2,$3::timestamptz)",
      [id, message, createdAtIso],
    );
  } else {
    await db.query("INSERT INTO br.product_feedback(id,page,category,message) VALUES ($1,'home','problem',$2)", [id, message]);
  }
  return id;
}

interface TriageRowState {
  triage_status: string; triage_category: string | null; triage_reason: string | null;
  severity: string | null; priority: string; github_issue_number: number | null;
  duplicate_of_issue_number: number | null; affected_count: number; agent_authorized: boolean;
  classification_attempts: number; next_attempt_at: string | null; triage_error: string | null;
}

async function triageRow(db: DbPool, id: string): Promise<TriageRowState> {
  return (await db.query<TriageRowState>(
    `SELECT triage_status, triage_category, triage_reason, severity, priority,
       github_issue_number, duplicate_of_issue_number, affected_count,
       agent_authorized, classification_attempts, next_attempt_at, triage_error
     FROM br.product_feedback WHERE id=$1`, [id],
  )).rows[0];
}

const bugVerdict = (over: Partial<MockClassification> = {}): MockClassification => ({
  category: 'bug', severity: 'high', confidence: 0.92,
  duplicate_of_issue_number: null, summary: 'Login button hangs on mobile',
  ...over,
});

it('routes sensitive feedback to private review without calling the classifier', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict());
  try {
    const id = await insertFeedback(db, 'My password is hunter2 and the OTP stopped working');
    expect(await processNextFeedback(db, config)).toBe(true);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('needs_review');
    expect(row.triage_reason).toBe('sensitive_signal');
    expect(row.github_issue_number).toBeNull();
    expect(calls.classifier).toBe(0);
    expect(calls.issues).toHaveLength(0);
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('rejects spam deterministically without the classifier', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict());
  try {
    const id = await insertFeedback(db, 'FREE MONEY earn $5000 with crypto casino bitcoin now');
    await processNextFeedback(db, config);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('rejected');
    expect(row.triage_reason).toBe('spam_signal');
    expect(calls.classifier).toBe(0);
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('auto-creates a sanitized issue and authorizes a confident routine bug', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict({ summary: 'Login button hangs on mobile, contact person@example.test' }));
  try {
    const id = await insertFeedback(db, 'Login button spins forever on my phone when I tap it repeatedly');
    await processNextFeedback(db, config);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('issue_created');
    expect(row.github_issue_number).toBe(101);
    expect(row.agent_authorized).toBe(true);
    expect(row.priority).toBe('high');
    expect(calls.issues).toHaveLength(1);
    expect(calls.issues[0].labels).toContain('severity:high');
    expect(calls.issues[0].labels).toContain('kattappa:queued');
    expect(calls.issues[0].labels).toContain('auto-triaged');
    expect(calls.issues[0].title).toBe('[Feedback] Login button hangs on mobile, contact [redacted-email]');
    // Automated issues are summary-only: the raw feedback message is never posted.
    expect(calls.issues[0].body).not.toContain('Login button spins forever on my phone when I tap it repeatedly');
    expect(calls.issues[0].body).toContain('Login button hangs on mobile');
    expect(calls.issues[0].body).toContain('Agent model: opencode-go/muse-ember-1.1');
    expect(calls.issues[0].body).toContain('Review model: codex/gpt-6.2-sol');
    expect(calls.issues[0].body).not.toContain('person@example.test');
    expect(calls.issues[0].body).toContain('[redacted-email]');
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('auto-created issue with a valid summary does not expose personal/medical detail from the raw message', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict({ summary: 'Reports page crashes on open' }));
  try {
    const id = await insertFeedback(db, 'My name is Ravi Kumar from Chennai and my diabetes report crashes every time I open it');
    await processNextFeedback(db, config);
    expect((await triageRow(db, id)).github_issue_number).toBe(101);
    expect(calls.issues).toHaveLength(1);
    expect(calls.issues[0].title).toBe('[Feedback] Reports page crashes on open');
    expect(calls.issues[0].body).toContain('Reports page crashes on open');
    expect(calls.issues[0].title).not.toContain('Ravi Kumar');
    expect(calls.issues[0].body).not.toContain('Ravi Kumar');
    expect(calls.issues[0].body).not.toContain('Chennai');
    expect(calls.issues[0].body).not.toContain('diabetes');
    expect(calls.issues[0].body).not.toContain('My name is Ravi Kumar from Chennai and my diabetes report crashes every time I open it');
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('withholds empty-summary feedback from automatic posting, then admin-confirmed issue uses sanitized text without the placeholder summary', async () => {
  const { db, config, app, origin, secret } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict({ summary: '' }));
  try {
    const id = await insertFeedback(db, 'My name is Ravi Kumar from Chennai and my diabetes report crashes every time I open it');
    const reportsId = await insertFeedback(db, 'Reports page crashes every time I open it on my phone');
    await processNextFeedback(db, config);
    await processNextFeedback(db, config);
    // No usable summary: neither row is auto-posted, so no issue body can
    // carry the raw message or the generic placeholder summary.
    expect(calls.issues).toHaveLength(0);
    for (const rowId of [id, reportsId]) {
      const row = await triageRow(db, rowId);
      expect(row.triage_status).toBe('needs_review');
      expect(row.triage_reason).toBe('no_usable_summary');
      expect(row.github_issue_number).toBeNull();
    }

    // After explicit admin review, the manual issue may use the sanitized
    // feedback text as its title, with no placeholder Summary line.
    const loginRes = await app.inject({
      method: 'POST', url: '/api/v1/admin/auth/login', headers: { origin },
      payload: { username: 'admin', password: 'correct horse battery staple' },
    });
    expect(loginRes.statusCode).toBe(202);
    const mfaCookie = loginRes.cookies.find((c) => c.name === '__Host-br_admin_mfa')?.value;
    const mfaRes = await app.inject({
      method: 'POST', url: '/api/v1/admin/auth/mfa', headers: { origin },
      cookies: { '__Host-br_admin_mfa': mfaCookie ?? '' },
      payload: { code: totpCode(secret, Math.floor(Date.now() / 30_000)) },
    });
    expect(mfaRes.statusCode).toBe(200);
    const cookie = mfaRes.cookies.find((c) => c.name === '__Host-br_admin')?.value ?? '';
    const created = await app.inject({
      method: 'POST', url: `/api/v1/admin/feedback/${reportsId}/github`, headers: { origin, 'content-type': 'application/json' },
      cookies: { '__Host-br_admin': cookie }, payload: { confirm: true },
    });
    expect(created.statusCode).toBe(200);
    expect(calls.issues).toHaveLength(1);
    expect(calls.issues[0].title).toBe('[Feedback] Reports page crashes every time I open it on my phone');
    expect(calls.issues[0].body).toContain('Reports page crashes every time I open it on my phone');
    expect(calls.issues[0].body).not.toContain('Summary: Feedback (see sanitized body)');
    expect(calls.issues[0].body).not.toContain('Feedback (see sanitized body)');
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('links semantic duplicates and increments the private affected count', async () => {
  const { db, config, app } = await setup();
  let verdict = bugVerdict();
  const { calls, spy } = mockFetch(() => verdict);
  try {
    const first = await insertFeedback(db, 'Login button spins forever on phone');
    await processNextFeedback(db, config);
    expect((await triageRow(db, first)).github_issue_number).toBe(101);

    verdict = bugVerdict({ duplicate_of_issue_number: 101, summary: 'Same login hang' });
    const second = await insertFeedback(db, 'Login hangs when I tap sign in on mobile');
    await processNextFeedback(db, config);
    const dup = await triageRow(db, second);
    expect(dup.triage_status).toBe('duplicate');
    expect(dup.duplicate_of_issue_number).toBe(101);
    expect((await triageRow(db, first)).affected_count).toBe(2);
    expect(calls.issues).toHaveLength(1);
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('puts feature requests in the backlog without agent authorization', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict({ category: 'feature', severity: 'medium', summary: 'Add dark mode' }));
  try {
    const id = await insertFeedback(db, 'Please add a dark mode for night use');
    await processNextFeedback(db, config);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('feature_backlog');
    expect(row.agent_authorized).toBe(false);
    expect(calls.issues[0].labels).toContain('backlog');
    expect(calls.issues[0].labels).not.toContain('kattappa:queued');
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('sends unclear low-confidence feedback to private review', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict({ category: 'unclear', confidence: 0.4, severity: 'low' }));
  try {
    const id = await insertFeedback(db, 'Something feels off');
    await processNextFeedback(db, config);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('needs_review');
    expect(row.triage_reason).toBe('semantic_unclear');
    expect(calls.issues).toHaveLength(0);
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('retries classifier failures with backoff instead of losing the row', async () => {
  const { db, config, app } = await setup();
  const { spy } = mockFetch(() => 'http500');
  try {
    const id = await insertFeedback(db, 'Reports page crashes on open');
    await processNextFeedback(db, config);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('pending');
    expect(row.classification_attempts).toBe(1);
    expect(row.next_attempt_at).not.toBeNull();
    expect(row.triage_error).toBe('classifier_failed');
    // Backoff: immediate next claim finds nothing due.
    expect(await processNextFeedback(db, config)).toBe(false);
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('creates the issue but withholds agent authorization when the hourly budget is exhausted', async () => {
  const { db, config, app } = await setup({ TRIAGE_MAX_AGENT_JOBS_PER_HOUR: '0' });
  const { calls, spy } = mockFetch(() => bugVerdict());
  try {
    const id = await insertFeedback(db, 'Login button spins forever on phone');
    await processNextFeedback(db, config);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('issue_created');
    expect(row.agent_authorized).toBe(false);
    expect(calls.issues).toHaveLength(1);
    expect(calls.issues[0].labels).not.toContain('kattappa:queued');
    expect(calls.issues[0].labels).not.toContain('kattappa:authorized');
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('batches low-severity bugs and flushes them after an hour', async () => {
  const { db, config, app } = await setup();
  const { calls, spy } = mockFetch(() => bugVerdict({ severity: 'low', confidence: 0.8, summary: 'Minor alignment glitch' }));
  try {
    const id = await insertFeedback(db, 'Small alignment glitch on cards');
    await processNextFeedback(db, config);
    expect((await triageRow(db, id)).triage_status).toBe('batched');
    expect(calls.issues).toHaveLength(0);
    expect(await flushBatchedFeedback(db, config)).toBe(0); // too fresh
    await db.query("UPDATE br.product_feedback SET created_at = now() - interval '2 hours' WHERE id=$1", [id]);
    expect(await flushBatchedFeedback(db, config)).toBe(1);
    const row = await triageRow(db, id);
    expect(row.triage_status).toBe('issue_created');
    expect(row.github_issue_number).toBe(101);
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});

it('admin override endpoints authorize and requeue (audited)', async () => {
  const { db, config, app, origin, secret } = await setup();
  const { spy } = mockFetch(() => bugVerdict());
  try {
    const id = await insertFeedback(db, 'Login button spins forever on phone');
    await processNextFeedback(db, config);

    const loginRes = await app.inject({
      method: 'POST', url: '/api/v1/admin/auth/login', headers: { origin },
      payload: { username: 'admin', password: 'correct horse battery staple' },
    });
    expect(loginRes.statusCode).toBe(202);
    const mfaCookie = loginRes.cookies.find((c) => c.name === '__Host-br_admin_mfa')?.value;
    const mfaRes = await app.inject({
      method: 'POST', url: '/api/v1/admin/auth/mfa', headers: { origin },
      cookies: { '__Host-br_admin_mfa': mfaCookie ?? '' },
      payload: { code: totpCode(secret, Math.floor(Date.now() / 30_000)) },
    });
    expect(mfaRes.statusCode).toBe(200);
    const cookie = mfaRes.cookies.find((c) => c.name === '__Host-br_admin')?.value ?? '';
    const headers = { origin, 'x-csrf-token': 'x' };
    const cookies = { '__Host-br_admin': cookie };

    // Force unauthorized state, then admin-authorize as override.
    await db.query('UPDATE br.product_feedback SET agent_authorized=false WHERE id=$1', [id]);
    const authRes = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/authorize-agent`, headers, cookies, payload: {} });
    expect(authRes.statusCode).toBe(200);
    expect(authRes.json().item.agentAuthorized).toBe(true);

    const requeueRes = await app.inject({ method: 'POST', url: `/api/v1/admin/feedback/${id}/requeue`, headers, cookies, payload: {} });
    expect(requeueRes.statusCode).toBe(200);
    expect(requeueRes.json().item.triageStatus).toBe('pending');

    const audit = (await db.query("SELECT action FROM br.admin_audit_log WHERE action LIKE 'feedback.%' ORDER BY created_at DESC")).rows;
    expect(audit.map((r: { action: string }) => r.action)).toContain('feedback.agent_authorize');
    expect(audit.map((r: { action: string }) => r.action)).toContain('feedback.requeue');
  } finally { spy.mockRestore(); await app.close(); await db.end(); }
});
