import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { loadConfig, RESERVED_SYNTHETIC_PHONE } from '../src/config.js';
import { hmacHex } from '../src/crypto.js';
import { createPglitePool, type DbPool } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { CaptureGateway } from '../src/gateway.js';
import { extractPdfText, looksMedical, OcrInputError, parseModelReply, type OcrExtractRequest, type OcrGateway, OcrUpstreamError } from '../src/ocr.js';
import { makePdf, makeMultiPagePdf } from './pdf-fixture.js';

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
  calls: OcrExtractRequest[] = [];
  error: OcrUpstreamError | null = null;
  reply = '';
  async extract(req: OcrExtractRequest): Promise<string> {
    this.calls.push(req);
    if (this.error) throw this.error;
    return this.reply;
  }
}

// Registry of every live resource created this file. Each db is registered as
// soon as it exists so even a failed setup()/setupNoOcr() that dies after
// creating the db still has that db cleaned up. afterEach drains apps then dbs
// in reverse order, and the db is always closed (finally) even if
// app.close() throws.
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
  await db.execScript(sql001);
  await db.execScript(sql002);
  await db.execScript(sql003);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('001_init','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('002_family','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('003_subscription','test')`);
  const config = loadConfig(testEnv());
  const gateway = new CaptureGateway();
  const ocr = new FakeOcrGateway();
  const app = await buildApp({ config, db, gateway, ocrGateway: ocr });
  entry.app = app;
  return { app, db, gateway, ocr };
}

async function setupNoOcr() {
  const entry = registerDb(await createPglitePool());
  const db = entry.db;
  const sql001 = readFileSync(join(__dirname, '..', 'migrations', '001_init.sql'), 'utf8');
  const sql002 = readFileSync(join(__dirname, '..', 'migrations', '002_family.sql'), 'utf8');
  const sql003 = readFileSync(join(__dirname, '..', 'migrations', '003_subscription.sql'), 'utf8');
  await db.execScript(sql001);
  await db.execScript(sql002);
  await db.execScript(sql003);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('001_init','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('002_family','test')`);
  await db.query(`INSERT INTO br.schema_migrations(version, checksum) VALUES ('003_subscription','test')`);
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

function pngBytes(size = 12000): Buffer {
  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pad = Buffer.alloc(Math.max(0, size - header.length));
  return Buffer.concat([header, pad]);
}

function jpegBytes(size = 12000): Buffer {
  const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const pad = Buffer.alloc(Math.max(0, size - header.length));
  return Buffer.concat([header, pad]);
}

// Minimal single-page PDF with NO text operators (scanned/image-only), used to
// prove such a PDF surfaces 422 pdf_no_text instead of a mislabeled rejection.
function makeBlankPdf(pad = 0): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>',
    '<< /Length 0 >>\nstream\n\nendstream',
  ];
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefStart = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 0; i < objects.length; i++) out += `${String(offsets[i + 1]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  const body = Buffer.from(out, 'latin1');
  return pad <= 0 ? body : Buffer.concat([body, Buffer.alloc(pad, 0x25)]);
}

function ocrBody(imageBase64: string, mimeType = 'image/png') {
  return { imageBase64, mimeType };
}

describe('config (ocr)', () => {
  it('defaults OpenCode Go base URL and model; absent key is null', () => {
    const c = loadConfig(testEnv());
    expect(c.opencodeGoBaseUrl).toBe('https://opencode.ai/zen/go/v1');
    expect(c.opencodeGoModel).toBe('glm-5.3-flash');
    expect(c.opencodeGoApiKey).toBeNull();
  });
  it('reads overrides and rejects malformed values fail-closed', () => {
    const c = loadConfig(testEnv({ OPENCODE_GO_BASE_URL: 'https://gw.example/v2', OPENCODE_GO_API_KEY: 'sk-secret', OPENCODE_GO_MODEL: 'glm-5.3-flash' }));
    expect(c.opencodeGoBaseUrl).toBe('https://gw.example/v2');
    expect(c.opencodeGoApiKey).toBe('sk-secret');
    expect(c.opencodeGoModel).toBe('glm-5.3-flash');
    expect(() => loadConfig(testEnv({ OPENCODE_GO_BASE_URL: 'not-a-url' }))).toThrow();
    expect(() => loadConfig(testEnv({ OPENCODE_GO_BASE_URL: 'ftp://x' }))).toThrow();
    expect(() => loadConfig(testEnv({ OPENCODE_GO_MODEL: '  ' }))).toThrow();
  });
});

describe('home medical device OCR', () => {
  const glucose = { testName: 'Blood Glucose', value: '114', unit: null, referenceRange: null };

  it('preserves a glucose value without guessing time, date, unit or context', () => {
    const result = parseModelReply(JSON.stringify({
      kind: 'report', source: 'glucometer', title: 'Blood glucose reading', labName: 'Device maker',
      reportDate: null, measurementTime: '25:00', results: [{ ...glucose, referenceRange: '70–100' }],
    }));
    expect(result).toEqual({ type: 'report', report: {
      source: 'glucometer', title: 'Blood glucose reading', labName: null,
      reportDate: null, results: [glucose],
    } });
  });

  it('does not collapse multiple device readings into a single date', () => {
    expect(() => parseModelReply(JSON.stringify({
      kind: 'report', source: 'glucometer', title: 'Blood glucose reading',
      reportDate: '2026-09-05', results: [glucose, { ...glucose, value: '120' }],
    }))).toThrow(OcrUpstreamError);
    expect(() => parseModelReply(JSON.stringify({
      kind: 'report', source: 'blood-pressure-monitor', title: 'Blood pressure reading',
      reportDate: '2026-09-05', results: [
        { testName: 'Systolic blood pressure', value: '122', unit: 'mmHg' },
        { testName: 'Systolic blood pressure', value: '126', unit: 'mmHg' },
        { testName: 'Diastolic blood pressure', value: '78', unit: 'mmHg' },
      ],
    }))).toThrow(OcrUpstreamError);
  });
});

describe('ocr extract endpoint', () => {
  let app: any, db: DbPool, gateway: CaptureGateway, ocr: FakeOcrGateway;
  beforeEach(async () => { ({ app, db, gateway, ocr } = await setup()); });

  async function authed(cookie?: string) {
    const { token } = await createInvite(db);
    const s = await signup(app, gateway, db, token);
    const ck = cookie ?? (s.verify.headers['set-cookie'] as string);
    return { cookie: ck };
  }

  it('requires a session (401)', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: headers(), payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(401);
  });

  it('CSRF origin enforced like other mutations', async () => {
    const { cookie } = await authed();
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { origin: 'https://evil.test', 'content-type': 'application/json', cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(401);
  });

  it('503 ocr_unavailable when no API key and no stub gateway', async () => {
    const { app: app2, db: db2, gateway: gw2 } = await setupNoOcr();
    const { token } = await createInvite(db2);
    const s = await signup(app2, gw2, db2, token);
    const ck = s.verify.headers['set-cookie'] as string;
    const r = await app2.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie: ck }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(503);
    expect(r.json()).toEqual({ error: { code: 'ocr_unavailable', message: 'Request failed' } });
  });

  it('415 bad_media_type when magic bytes do not match declared type', async () => {
    const { cookie } = await authed();
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(jpegBytes().toString('base64'), 'image/png') });
    expect(r.statusCode).toBe(415);
    expect(r.json()).toEqual({ error: { code: 'bad_media_type', message: 'Request failed' } });
    expect(ocr.calls.length).toBe(0);
  });

  it('415 bad_media_type when data-URL media type contradicts declared type', async () => {
    const { cookie } = await authed();
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(`data:image/jpeg;base64,${pngBytes().toString('base64')}`, 'image/png') });
    expect(r.statusCode).toBe(415);
  });

  it('400 on undersized image and invalid base64', async () => {
    const { cookie } = await authed();
    const small = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes(512).toString('base64')) });
    expect(small.statusCode).toBe(400);
    expect(small.json().error.code).toBe('bad_request');
    const bad = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody('not base64 !!!') });
    expect(bad.statusCode).toBe(400);
    expect(ocr.calls.length).toBe(0);
  });

  it('happy path: structured report, no-store, in-memory header, audited with no payload', async () => {
    const { cookie } = await authed();
    ocr.reply = '```json\n{"kind":"report","title":"Complete Blood Count","reportDate":"2026-08-01","labName":"City Diagnostics","results":[{"testName":"Haemoglobin","value":"13.2","unit":"g/dL","referenceRange":"13.0-17.0"},{"testName":"WBC","value":"6,200","unit":"/cumm","referenceRange":"4000-11000"}]}\n```';
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body.rejected).toBe(false);
    expect(body.report).toEqual({
      title: 'Complete Blood Count',
      reportDate: '2026-08-01',
      labName: 'City Diagnostics',
      results: [
        { testName: 'Haemoglobin', value: '13.2', unit: 'g/dL', referenceRange: '13.0-17.0' },
        { testName: 'WBC', value: '6,200', unit: '/cumm', referenceRange: '4000-11000' },
      ],
    });
    expect(r.headers['cache-control']).toMatch(/no-store/);
    expect(r.headers['x-ocr-image-storage']).toBe('none');
    expect(r.headers['x-ocr-file-storage']).toBe('none');
    // gateway received an in-memory data URL, not a path or stored object
    expect(ocr.calls.length).toBe(1);
    expect(ocr.calls[0].mimeType).toBe('image/png');
    expect(ocr.calls[0].dataUrl).toMatch(/^data:image\/png;base64,/);
    // audit: action only, no ref id, no clinical values
    const rows = (await db.query("SELECT user_id, action, ref_type, ref_id FROM br.audit_events WHERE action='ocr_extract'")).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: 'ocr_extract', ref_type: 'ocr', ref_id: null });
    expect(rows[0].user_id).toBeTruthy();
    expect(JSON.stringify(rows)).not.toMatch(/Haemoglobin|13\.2|City Diagnostics/);
  });

  it('device photo drafts persist reviewed glucose and blood-pressure results through report CRUD', async () => {
    await db.execScript(readFileSync(join(__dirname, '..', 'migrations', '005_managed_profiles_timed.sql'), 'utf8'));
    const { cookie } = await authed();
    const person = await app.inject({
      method: 'POST', url: '/api/v1/people', headers: { ...headers(), cookie },
      payload: { displayName: 'Synthetic reader', relationship: 'self', consent: { accepted: true, version: 'pilot-v1' } },
    });
    expect(person.statusCode).toBe(201);
    const url = `/api/v1/people/${person.json().person.id}/reports`;
    const images = [
      { source: 'glucometer', title: 'Blood glucose reading', measurementTime: '08:15', results: [
        { testName: 'Blood Glucose', value: '112', unit: 'mg/dL', referenceRange: null },
      ] },
      { source: 'blood-pressure-monitor', title: 'Blood pressure reading', measurementTime: '09:30', results: [
        { testName: 'Systolic blood pressure', value: '122', unit: 'mmHg', referenceRange: null },
        { testName: 'Diastolic blood pressure', value: '78', unit: 'mmHg', referenceRange: null },
        { testName: 'Pulse rate', value: '72', unit: 'bpm', referenceRange: null },
      ] },
    ];
    for (const image of images) {
      ocr.reply = JSON.stringify({ kind: 'report', ...image, reportDate: '2026-09-05', labName: null });
      const extracted = await app.inject({
        method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie },
        payload: ocrBody(pngBytes().toString('base64')),
      });
      expect(extracted.statusCode).toBe(200);
      expect(extracted.headers['x-ocr-file-storage']).toBe('none');
      const draft = extracted.json().report;
      expect(draft).toMatchObject(image);
      const before = await app.inject({ method: 'GET', url, headers: { cookie } });
      expect(before.json().reports).toHaveLength(images.indexOf(image));
      const saved = await app.inject({
        method: 'POST', url, headers: { ...headers(), cookie },
        payload: { title: draft.title, reportDate: draft.reportDate, measurementTime: draft.measurementTime, results: draft.results.map((r: { testName: string; value: string; unit: string }) => ({ testName: r.testName, value: r.value, unit: r.unit })) },
      });
      expect(saved.statusCode).toBe(201);
      const savedReport = saved.json().report;
      expect(savedReport.measurementTime).toBe(image.measurementTime);
      expect(savedReport.results).toEqual(expect.arrayContaining(image.results.map((r) => expect.objectContaining({ testName: r.testName, value: r.value, unit: r.unit }))));
    }
    const stored = await app.inject({ method: 'GET', url, headers: { cookie } });
    expect(stored.json().reports).toHaveLength(2);
  });

  it('truncates long values to caps and caps results at 30', async () => {
    const { cookie } = await authed();
    const long = 'x'.repeat(200);
    const results = Array.from({ length: 35 }, (_, i) => ({ testName: `t${i}`, value: `${i}`, unit: null, referenceRange: null }));
    ocr.reply = JSON.stringify({ kind: 'report', title: long, reportDate: '2026-08-01', labName: long, results });
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(200);
    const report = r.json().report;
    expect(report.title.length).toBe(120);
    expect(report.labName!.length).toBe(120);
    expect(report.results.length).toBe(30);
    expect(report.results[0].testName.length).toBeLessThanOrEqual(120);
  });

  it('reject path returns 200 with report null and rejected true', async () => {
    const { cookie } = await authed();
    ocr.reply = '{"kind":"reject"}';
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ report: null, rejected: true });
    expect(r.headers['x-ocr-image-storage']).toBe('none');
    const rows = (await db.query("SELECT action, ref_type FROM br.audit_events WHERE action='ocr_extract'")).rows;
    expect(rows).toHaveLength(1);
  });

  it('502 ocr_upstream on gateway failure (only code logged)', async () => {
    const { cookie } = await authed();
    ocr.error = new OcrUpstreamError('timeout');
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(502);
    expect(r.json()).toEqual({ error: { code: 'ocr_upstream', message: 'Request failed' } });
    const rows = (await db.query("SELECT action FROM br.audit_events WHERE action='ocr_extract'")).rows;
    expect(rows).toHaveLength(0);
  });

  it('502 ocr_upstream on unusable model content', async () => {
    const { cookie } = await authed();
    ocr.reply = 'Sure, here is some text instead of JSON.';
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(502);
    expect(r.json().error.code).toBe('ocr_upstream');
  });

  it('429 rate_limited with Retry-After when per-user hour bucket exhausted', async () => {
    const { cookie } = await authed();
    const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie } });
    const userId = me.json().user.id;
    await db.query('INSERT INTO br.rate_buckets(key, window_start, count) VALUES ($1,$2,30)', [`ocr:u:${userId}:h`, new Date(Date.now() - 60_000).toISOString()]);
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(pngBytes().toString('base64')) });
    expect(r.statusCode).toBe(429);
    expect(r.json()).toEqual({ error: { code: 'rate_limited', message: 'Request failed' } });
    expect(r.headers['retry-after']).toMatch(/^\d+$/);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    expect(ocr.calls.length).toBe(0);
  });

  describe('ocr extract endpoint — PDF', () => {
    const PDF = 'application/pdf';
    const MIN = 10 * 1024;

    function pdfBody(bytes: Buffer, mimeType = PDF) {
      return { imageBase64: bytes.toString('base64'), mimeType };
    }

    it('400 on PDF below the 10KiB size floor', async () => {
      const { cookie } = await authed();
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makePdf('Haemoglobin 13.2', 512)) });
      expect(r.statusCode).toBe(400);
      expect(r.json().error.code).toBe('bad_request');
      expect(ocr.calls.length).toBe(0);
    });

    it('400 on PDF above the 25MiB size cap', async () => {
      const { cookie } = await authed();
      const big = Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(25 * 1024 * 1024 + 1, 0x20)]);
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(big) });
      expect(r.statusCode).toBe(400);
      expect(r.json().error.code).toBe('bad_request');
      expect(ocr.calls.length).toBe(0);
    });

    it('415 bad_media_type when declared application/pdf does not match magic bytes', async () => {
      const { cookie } = await authed();
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(pngBytes(MIN + 100), PDF) });
      expect(r.statusCode).toBe(415);
      expect(r.json()).toEqual({ error: { code: 'bad_media_type', message: 'Request failed' } });
      expect(ocr.calls.length).toBe(0);
    });

    it('400 bad_request on a corrupt PDF that passes magic sniffing', async () => {
      const { cookie } = await authed();
      const corrupt = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(MIN, 0x41)]);
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(corrupt) });
      expect(r.statusCode).toBe(400);
      expect(r.json().error.code).toBe('bad_request');
      expect(ocr.calls.length).toBe(0);
    });

    it('non-medical PDF text is rejected without calling the model', async () => {
      const { cookie } = await authed();
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makePdf('Invoice No. 1234 dated 2026-08-01', MIN)) });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ report: null, rejected: true });
      expect(r.headers['x-ocr-image-storage']).toBe('none');
      expect(ocr.calls.length).toBe(0);
    });

    it('medical PDF text is structured via the gateway in text mode', async () => {
      const { cookie } = await authed();
      ocr.reply = JSON.stringify({ kind: 'report', title: 'Complete Blood Count', reportDate: '2026-08-01', labName: 'City Diagnostics', results: [{ testName: 'Haemoglobin', value: '13.2', unit: 'g/dL', referenceRange: '13.0-17.0' }] });
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makePdf('Patient Name sample Complete Blood Count Haemoglobin 13.2 g/dL', MIN)) });
      expect(r.statusCode).toBe(200);
      const body = r.json();
      expect(body.rejected).toBe(false);
      expect(body.report.title).toBe('Complete Blood Count');
      expect(body.report.results).toHaveLength(1);
      expect(r.headers['cache-control']).toMatch(/no-store/);
      expect(r.headers['x-ocr-image-storage']).toBe('none');
      // gateway received the bounded extracted text (not an image), never logged
      expect(ocr.calls.length).toBe(1);
      expect(ocr.calls[0].mimeType).toBe(PDF);
      expect(ocr.calls[0].text).toMatch(/Haemoglobin/);
      expect((ocr.calls[0].text ?? '').length).toBeLessThanOrEqual(24000);
      // audit: action only, no clinical values or extracted text
      const rows = (await db.query("SELECT action, ref_type, ref_id FROM br.audit_events WHERE action='ocr_extract'")).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: 'ocr_extract', ref_type: 'ocr', ref_id: null });
      expect(JSON.stringify(rows)).not.toMatch(/Haemoglobin|13\.2/);
    });

    it('scanned/image-only PDF has no text layer -> 422 pdf_no_text (not mislabeled non-medical)', async () => {
      const { cookie } = await authed();
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makeBlankPdf(MIN)) });
      expect(r.statusCode).toBe(422);
      expect(r.json()).toEqual({ error: { code: 'pdf_no_text', message: 'Request failed' } });
      expect(ocr.calls.length).toBe(0);
    });

    it('PDF longer than the bounded structuring limit -> 422 pdf_too_long (no silent truncation)', async () => {
      const { cookie } = await authed();
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makePdf('Haemoglobin '.repeat(2500), MIN)) });
      expect(r.statusCode).toBe(422);
      expect(r.json().error.code).toBe('pdf_too_long');
      expect(ocr.calls.length).toBe(0);
    });

    it('PDF text above the old 6000-char cap but within 24000 is structured (not 422)', async () => {
      const { cookie } = await authed();
      ocr.reply = JSON.stringify({ kind: 'report', title: 'Complete Blood Count', reportDate: '2026-08-01', labName: 'City Diagnostics', results: [{ testName: 'Haemoglobin', value: '13.2', unit: 'g/dL', referenceRange: '13.0-17.0' }] });
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makePdf('Haemoglobin '.repeat(1000), MIN)) });
      expect(r.statusCode).toBe(200);
      expect(r.json().rejected).toBe(false);
      expect(ocr.calls.length).toBe(1);
      const sent = (ocr.calls[0].text ?? '').length;
      expect(sent).toBeGreaterThan(6000);
      expect(sent).toBeLessThanOrEqual(24000);
    });

    it('PDF above the old 10MiB cap but within 25MiB is accepted', async () => {
      const { cookie } = await authed();
      ocr.reply = JSON.stringify({ kind: 'report', title: 'Complete Blood Count', reportDate: '2026-08-01', labName: 'City Diagnostics', results: [{ testName: 'Haemoglobin', value: '13.2', unit: 'g/dL', referenceRange: '13.0-17.0' }] });
      const pdf = makePdf('Patient Name sample Complete Blood Count Haemoglobin 13.2 g/dL', 11 * 1024 * 1024);
      expect(pdf.length).toBeGreaterThan(10 * 1024 * 1024);
      expect(pdf.length).toBeLessThanOrEqual(25 * 1024 * 1024);
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(pdf) });
      expect(r.statusCode).toBe(200);
      expect(r.json().rejected).toBe(false);
      expect(ocr.calls.length).toBe(1);
    });

    it('30-page PDF (above the old 25-page cap, within 50) is accepted', async () => {
      const { cookie } = await authed();
      ocr.reply = JSON.stringify({ kind: 'report', title: 'Complete Blood Count', reportDate: '2026-08-01', labName: 'City Diagnostics', results: [{ testName: 'Haemoglobin', value: '13.2', unit: 'g/dL', referenceRange: '13.0-17.0' }] });
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makeMultiPagePdf('Patient Name sample Complete Blood Count Haemoglobin 13.2 g/dL', 30, MIN)) });
      expect(r.statusCode).toBe(200);
      expect(r.json().rejected).toBe(false);
      expect(ocr.calls.length).toBe(1);
    });

    it('51-page PDF -> 422 pdf_too_long (above the 50-page cap)', async () => {
      const { cookie } = await authed();
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makeMultiPagePdf('Haemoglobin 13.2', 51, MIN)) });
      expect(r.statusCode).toBe(422);
      expect(r.json().error.code).toBe('pdf_too_long');
      expect(ocr.calls.length).toBe(0);
    });

    it('PDF requests share the same per-user rate buckets as photos (429)', async () => {
      const { cookie } = await authed();
      const me = await app.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie } });
      const userId = me.json().user.id;
      await db.query('INSERT INTO br.rate_buckets(key, window_start, count) VALUES ($1,$2,30)', [`ocr:u:${userId}:h`, new Date(Date.now() - 60_000).toISOString()]);
      const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: pdfBody(makePdf('Haemoglobin 13.2', MIN)) });
      expect(r.statusCode).toBe(429);
      expect(r.json()).toEqual({ error: { code: 'rate_limited', message: 'Request failed' } });
      expect(ocr.calls.length).toBe(0);
    });
  });

  // ---- PDF OCR (additional coverage beyond the PDF describe above) ----

  const PDF_MIN = 10 * 1024;
  const medicalPdf = () => makePdf('Patient Name sample Complete Blood Count Haemoglobin 13.2 g/dL', PDF_MIN);

  it('medical heuristic: terms detected / absent', () => {
    expect(looksMedical('Haemoglobin 13.2 g/dL, Glucose 92 mg/dL')).toBe(true);
    expect(looksMedical('Movie ticket - INOX, screen 4, seat D12, price Rs. 450')).toBe(false);
    expect(looksMedical('PATIENT NAME: TEST, LAB REPORT, CHOLESTEROL 180')).toBe(true);
  });

  it('PDF: model reject for a medical document still yields 200 rejected', async () => {
    const { cookie } = await authed();
    ocr.reply = '{"kind":"reject"}';
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(medicalPdf().toString('base64'), 'application/pdf') });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ report: null, rejected: true });
  });

  it('PDF: non-JSON model output maps to 502 ocr_upstream', async () => {
    const { cookie } = await authed();
    ocr.reply = 'Sure, here is some text instead of JSON.';
    const r = await app.inject({ method: 'POST', url: '/api/v1/ocr/extract', headers: { ...headers(), cookie }, payload: ocrBody(medicalPdf().toString('base64'), 'application/pdf') });
    expect(r.statusCode).toBe(502);
    expect(r.json().error.code).toBe('ocr_upstream');
  });
});
