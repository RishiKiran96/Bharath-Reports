import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createPglitePool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { hashToken, hmacHex } from '../src/crypto.js';

it('validates Google and email sign-in, reuses accounts, and stores tour and feedback', async () => {
  const db = await createPglitePool();
  const origin = 'https://example.test';
  const config = loadConfig({ DATABASE_URL: 'test', APP_ORIGIN: origin, NODE_ENV: 'production',
    SESSION_PEPPER: 'synthetic-test-pepper-at-least-32-chars', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', BREVO_API_KEY: 'test-brevo', AUTH_EMAIL_FROM: 'login@example.test' });
  const app = await buildApp({ config, db });
  try {
    const dir = join(__dirname, '..', 'migrations');
    for (const file of readdirSync(dir).filter(f => /^\d+_.*\.sql$/.test(f)).sort()) {
      await db.execScript(readFileSync(join(dir, file), 'utf8'));
    }
    const headers = { origin, 'content-type': 'application/json' };
    let deliveredCode = '';
    const exchange = vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('api.brevo.com')) {
        const delivery = JSON.parse(String(init?.body));
        expect(delivery.to).toEqual([{ email: 'demo@example.test' }]);
        deliveredCode = delivery.textContent.match(/\b\d{6}\b/)[0];
        return Response.json({ messageId: 'test-delivery' }, { status: 201 });
      }
      return String(url).includes('/token') ? Response.json({ access_token: 'fake-provider-token' }) : Response.json({ sub: 'stable-google-subject', email_verified: true });
    });
    async function signIn(rememberMe = false) {
      const start = await app.inject({ method: 'POST', url: '/api/v1/auth/google/start', headers, payload: rememberMe ? { rememberMe } : {} });
      expect(start.statusCode).toBe(200);
      const googleUrl = new URL(start.json().url);
      expect(googleUrl.searchParams.get('code_challenge_method')).toBe('S256');
      expect(googleUrl.searchParams.has('prompt')).toBe(false);
      const cookie = start.cookies[0];
      expect(cookie.httpOnly).toBe(true);
      expect(cookie.secure).toBe(true);
      const callback = `/api/v1/auth/google/callback?code=fake&state=${googleUrl.searchParams.get('state')}`;
      const rejected = await app.inject({ method: 'GET', url: callback });
      expect(rejected.headers.location).toBe('/login?google=failed');
      const [verifier, preference] = cookie.value.split('.');
      const tampered = cookie.value.replace(`.${preference}.`, preference === '1' ? '.0.' : '.1.');
      const tamperedCallback = await app.inject({ method: 'GET', url: callback, cookies: { [cookie.name]: tampered } });
      expect(tamperedCallback.headers.location).toBe('/login?google=failed');
      const expiredFlow = `${verifier}.${preference}.${Date.now() - 601_000}`;
      const expiredState = hmacHex(config.pepper, 'google-state', expiredFlow);
      const expiredCallback = await app.inject({ method: 'GET', url: `/api/v1/auth/google/callback?code=fake&state=${expiredState}`, cookies: { [cookie.name]: expiredFlow } });
      expect(expiredCallback.headers.location).toBe('/login?google=failed');
      const accepted = await app.inject({ method: 'GET', url: callback, cookies: { [cookie.name]: cookie.value } });
      expect(accepted.headers.location).toBe('/records');
      const session = accepted.cookies.find(c => c.name === '__Host-br_session')!;
      const ttlSeconds = (rememberMe ? 30 : 1) * 86400;
      expect(session.maxAge).toBe(ttlSeconds);
      expect(session.httpOnly).toBe(true);
      expect(session.secure).toBe(true);
      expect(session.sameSite).toBe('Lax');
      const stored = (await db.query('SELECT expires_at FROM br.sessions WHERE token_hash=$1', [hashToken(config.pepper, session.value)])).rows[0];
      const remainingMillis = new Date(stored.expires_at).getTime() - Date.now();
      expect(remainingMillis).toBeGreaterThan(ttlSeconds * 1000 - 5000);
      expect(remainingMillis).toBeLessThanOrEqual(ttlSeconds * 1000);
      const cookies = { [session.name]: session.value };
      const me = await app.inject({ method: 'GET', url: '/api/v1/session', cookies });
      expect(me.statusCode).toBe(200);
      return { cookies, user: me.json().user.id };
    }
    const options = await app.inject({ method: 'GET', url: '/api/v1/auth/options' });
    expect(options.json()).toEqual({ google: true, email: true, phone: false });
    const disabledOtp = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', headers,
      payload: { challengeId: '00000000-0000-4000-8000-000000000000', code: '123456' } });
    expect(disabledOtp.statusCode).toBe(401);
    const first = await signIn();
    const second = await signIn(true);
    expect(second.user).toBe(first.user);
    expect(exchange).toHaveBeenCalledTimes(4);
    const account = (await db.query('SELECT phone_hmac, google_subject_hmac FROM br.users')).rows;
    expect(account).toHaveLength(1);
    expect(account[0].phone_hmac).toBeNull();
    expect(account[0].google_subject_hmac).not.toBe('stable-google-subject');
    async function requestEmail() {
      const request = await app.inject({ method: 'POST', url: '/api/v1/auth/email/request', headers, payload: { email: 'Demo@example.test' } });
      expect(request.statusCode).toBe(202);
      expect(request.body).not.toContain(deliveredCode);
      return request.json().challengeId as string;
    }
    const challengeId = await requestEmail();
    const wrongCode = deliveredCode === '111111' ? '222222' : '111111';
    const wrong = await app.inject({ method: 'POST', url: '/api/v1/auth/email/verify', headers, payload: { challengeId, code: wrongCode } });
    expect(wrong.statusCode).toBe(401);
    const emailLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/email/verify', headers, payload: { challengeId, code: deliveredCode } });
    expect(emailLogin.statusCode).toBe(200);
    expect(emailLogin.json().user.id).not.toBe(first.user);
    const replay = await app.inject({ method: 'POST', url: '/api/v1/auth/email/verify', headers, payload: { challengeId, code: deliveredCode } });
    expect(replay.statusCode).toBe(401);
    await db.query("UPDATE br.rate_buckets SET window_start=now()-interval '2 minutes' WHERE key LIKE 'email:address:%:m'");
    const nextChallenge = await requestEmail();
    const repeated = await app.inject({ method: 'POST', url: '/api/v1/auth/email/verify', headers, payload: { challengeId: nextChallenge, code: deliveredCode } });
    expect(repeated.json().user.id).toBe(emailLogin.json().user.id);
    const tour = await app.inject({ method: 'GET', url: '/api/v1/onboarding', cookies: first.cookies });
    expect(tour.json()).toEqual({ completed: false });
    const finish = await app.inject({ method: 'POST', url: '/api/v1/onboarding', headers, cookies: first.cookies, payload: {} });
    expect(finish.statusCode).toBe(204);
    const finishRepeated = await app.inject({ method: 'POST', url: '/api/v1/onboarding', headers, cookies: first.cookies, payload: {} });
    expect(finishRepeated.statusCode).toBe(204);
    expect((await db.query("SELECT id FROM br.app_events WHERE name='onboarding_completed'")).rows).toHaveLength(1);
    const seen = await app.inject({ method: 'GET', url: '/api/v1/onboarding', cookies: second.cookies });
    expect(seen.json()).toEqual({ completed: true });
    const feedback = await app.inject({ method: 'POST', url: '/api/v1/feedback', headers, payload: { page: 'home', category: 'suggestion', message: 'Improve navigation' } });
    expect(feedback.statusCode).toBe(204);
    expect((await db.query('SELECT page, category FROM br.product_feedback')).rows).toEqual([{ page: 'home', category: 'suggestion' }]);
    const wrongPage = await app.inject({ method: 'POST', url: '/api/v1/feedback', headers, payload: { page: 'anything', category: 'suggestion', message: 'x' } });
    expect(wrongPage.statusCode).toBe(400);
    const logout = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers, cookies: second.cookies, payload: {} });
    expect(logout.statusCode).toBe(204);
    expect(logout.cookies.find(c => c.name === '__Host-br_session')?.value).toBe('');
    expect((await app.inject({ method:'GET', url:'/api/v1/session', cookies: second.cookies })).statusCode).toBe(401);
    expect((await app.inject({ method:'GET', url:'/api/v1/session', cookies: first.cookies })).statusCode).toBe(200);
  } finally { vi.restoreAllMocks(); await app.close(); await db.end(); }
});
