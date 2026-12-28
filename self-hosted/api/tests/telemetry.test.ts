import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createPglitePool } from '../src/db.js';
import { buildApp } from '../src/app.js';

const WEBSITE = '11111111-1111-4111-8111-111111111111';

it('records sanitized events and never sends PHI or feedback text to telemetry', async () => {
  const db = await createPglitePool();
  const origin = 'https://example.test';
  const config = loadConfig({
    DATABASE_URL: 'test', APP_ORIGIN: origin, NODE_ENV: 'production',
    SESSION_PEPPER: 'synthetic-test-pepper-at-least-32-chars',
    GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret',
    UMAMI_INTERNAL_URL: 'http://umami.internal:3000', UMAMI_WEBSITE_ID: WEBSITE,
  });
  const app = await buildApp({ config, db });
  const umamiCalls: Array<{ url: string; raw: string; payload: Record<string, unknown> }> = [];
  const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url);
    if (u.includes('/api/send')) {
      const raw = String(init?.body ?? '');
      const parsed = JSON.parse(raw) as { payload?: Record<string, unknown> };
      umamiCalls.push({ url: u, raw, payload: parsed.payload ?? {} });
      return Response.json({ cache: 'test' });
    }
    if (u.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'fake-provider-token' });
    if (u.includes('openidconnect.googleapis.com')) return Response.json({ sub: 'stable-google-subject', email_verified: true });
    return Response.json({}, { status: 200 });
  });
  try {
    const dir = join(__dirname, '..', 'migrations');
    for (const file of readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()) {
      await db.execScript(readFileSync(join(dir, file), 'utf8'));
    }
    const headers = { origin, 'content-type': 'application/json' };
    const start = await app.inject({ method: 'POST', url: '/api/v1/auth/google/start', headers, payload: {} });
    const googleUrl = new URL(start.json().url);
    const cookie = start.cookies[0];
    const callback = `/api/v1/auth/google/callback?code=fake&state=${googleUrl.searchParams.get('state')}`;
    const accepted = await app.inject({ method: 'GET', url: callback, cookies: { [cookie.name]: cookie.value } });
    expect(accepted.statusCode).toBe(302);
    const session = accepted.cookies.find((c) => c.name === '__Host-br_session')!;
    const cookies = { [session.name]: session.value };

    const eventNames = (await db.query('SELECT name FROM br.app_events ORDER BY created_at')).rows.map((r) => r.name);
    expect(eventNames).toContain('registration');
    expect(eventNames).toContain('login');
    const reg = umamiCalls.find((c) => c.payload.name === 'registration');
    expect(reg).toBeTruthy();
    expect(reg!.url).toBe('http://umami.internal:3000/api/send');
    expect(JSON.stringify(reg!.payload)).not.toMatch(/stable-google-subject|fake-provider-token|@/);

    // Signed-in feedback links to the user; the message text never reaches telemetry.
    const marker = 'PHI-SECRET-FEEDBACK-123';
    const fb = await app.inject({ method: 'POST', url: '/api/v1/feedback', headers, cookies, payload: { page: 'all', category: 'problem', message: marker } });
    expect(fb.statusCode).toBe(204);
    const fbRow = (await db.query('SELECT user_id, message FROM br.product_feedback')).rows[0];
    expect(fbRow.user_id).toBeTruthy();
    expect(fbRow.message).toBe(marker);
    const fbEvent = umamiCalls.find((c) => c.payload.name === 'feedback_submitted');
    expect(fbEvent).toBeTruthy();
    expect(JSON.stringify(fbEvent!.payload)).not.toContain(marker);
    expect(fbEvent!.payload.data).toEqual({ page: 'all', category: 'problem' });

    // Report creation success and failure carry only allowlisted event names/reasons.
    const person = await app.inject({ method: 'POST', url: '/api/v1/people', headers, cookies, payload: { displayName: 'Synthetic Person', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } } });
    expect(person.statusCode).toBe(201);
    const personId = person.json().person.id;
    const report = await app.inject({ method: 'POST', url: `/api/v1/people/${personId}/reports`, headers, cookies, payload: { title: 'PHI-TITLE', reportDate: '2026-12-26', results: [{ testName: 'Glucose', value: 'PHI-VALUE' }] } });
    expect(report.statusCode).toBe(201);
    const failed = await app.inject({ method: 'POST', url: `/api/v1/people/${personId}/reports`, headers, cookies, payload: { title: 'x' } });
    expect(failed.statusCode).toBe(400);
    const createdEvent = umamiCalls.find((c) => c.payload.name === 'report_created');
    const failedEvent = umamiCalls.find((c) => c.payload.name === 'report_create_failed');
    expect(createdEvent).toBeTruthy();
    expect(failedEvent).toBeTruthy();
    expect(JSON.stringify(umamiCalls)).not.toMatch(/PHI-TITLE|PHI-VALUE|PHI-SECRET|Synthetic Person|Glucose/);
    const names = (await db.query('SELECT name, reason FROM br.app_events ORDER BY created_at')).rows;
    expect(names.some((r) => r.name === 'report_created')).toBe(true);
    expect(names.some((r) => r.name === 'report_create_failed' && r.reason === 'validation')).toBe(true);
  } finally {
    fetchSpy.mockRestore();
    await app.close();
    await db.end();
  }
});
