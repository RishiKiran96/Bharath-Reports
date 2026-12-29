// SPDX-License-Identifier: AGPL-3.0-only
// OCR photo extraction — memory-only pipeline. Photos are NEVER stored: they
// are decoded, sniffed, size-bounded and sent to the OpenCode Go gateway
// entirely in process memory, then discarded when the response is sent. No
// disk writes, no DB rows for images or extracted values; the client saves
// structured fields later via the existing report endpoints.

import { randomUUID } from "node:crypto";
import { Worker } from 'node:worker_threads';

export const OCR_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;
export type OcrMimeType = (typeof OCR_MIME_TYPES)[number];

export const OCR_MIN_IMAGE_BYTES = 10 * 1024;
export const OCR_MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const OCR_MIN_PDF_BYTES = 10 * 1024;
export const OCR_MAX_PDF_BYTES = 25 * 1024 * 1024;
export const OCR_MAX_RESULTS = 30;
export const OCR_UPSTREAM_TIMEOUT_MS = 45 * 1000;

// PDF text sent to the structuring model is bounded; the full text is never
// stored or logged, and never exceeds this many chars.
export const OCR_PDF_TEXT_LIMIT = 24000;

// Max pages a single OCR PDF may parse. Bounds parser work before text is
// chased across many pages. Exceeding this is a 422 pdf_too_long.
export const OCR_MAX_PDF_PAGES = 50;

// Length caps mirror reportCreateSchema; OCR truncates instead of failing.
export const OCR_MAX_TITLE = 120;
export const OCR_MAX_NAME = 120;
export const OCR_MAX_VALUE = 120;
export const OCR_MAX_UNIT = 40;
export const OCR_MAX_RANGE = 120;

// Client/input validation failures. `status` maps to the HTTP reply code.
export class OcrInputError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(code);
    this.name = 'OcrInputError';
  }
}

// Upstream/gateway failures or model output we cannot use. Only `code` is
// ever logged — never the key, image bytes or model content.
export class OcrUpstreamError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'OcrUpstreamError';
  }
}

export interface DecodedImage {
  mimeType: OcrMimeType;
  /** Present for raster images (png/jpeg/webp) as an in-memory data URL. */
  dataUrl?: string;
  /** Raw decoded bytes (always present; used for PDF text extraction). */
  bytes: Buffer;
}

// Accepts either raw base64 or a data: URL (ImageReader-style). The declared
// mimeType must match both any data-URL media type and the actual magic bytes.
// Raster images must be >=10KiB and <=4MiB decoded; PDFs >=10KiB and <=25MiB.
export function decodeAndSniff(mimeType: OcrMimeType, imageBase64: string): DecodedImage {
  const raw = imageBase64.trim();
  let b64 = raw;
  let dataMime: OcrMimeType | null = null;
  if (/^data:/i.test(raw)) {
    const m = /^data:(image\/(png|jpeg|webp)|application\/pdf);base64,([\s\S]*)$/i.exec(raw);
    if (!m) throw new OcrInputError(400, 'bad_request');
    const kind = m[1].toLowerCase();
    dataMime = kind === 'image/png' ? 'image/png' : kind === 'image/jpeg' ? 'image/jpeg' : kind === 'application/pdf' ? 'application/pdf' : 'image/webp';
    b64 = m[3];
  }
  const cleaned = b64.replace(/\s+/g, '');
  if (cleaned.length === 0) throw new OcrInputError(400, 'bad_request');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) throw new OcrInputError(400, 'bad_request');
  if (dataMime && dataMime !== mimeType) throw new OcrInputError(415, 'bad_media_type');
  const bytes = Buffer.from(cleaned, 'base64');
  if (mimeType === 'application/pdf') {
    if (bytes.length < OCR_MIN_PDF_BYTES) throw new OcrInputError(400, 'bad_request');
    if (bytes.length > OCR_MAX_PDF_BYTES) throw new OcrInputError(400, 'bad_request');
    if (!matchesMagic(bytes, mimeType)) throw new OcrInputError(415, 'bad_media_type');
    return { mimeType, bytes };
  }
  if (bytes.length < OCR_MIN_IMAGE_BYTES) throw new OcrInputError(400, 'bad_request');
  if (bytes.length > OCR_MAX_IMAGE_BYTES) throw new OcrInputError(400, 'bad_request');
  if (!matchesMagic(bytes, mimeType)) throw new OcrInputError(415, 'bad_media_type');
  return { mimeType, bytes, dataUrl: `data:${mimeType};base64,${bytes.toString('base64')}` };
}

function matchesMagic(bytes: Buffer, mime: OcrMimeType): boolean {
  if (mime === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  // image/webp: "RIFF" at 0..3, "WEBP" at 8..11.
  if (mime === 'application/pdf') return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d; // "%PDF-"
  return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
}

export interface OcrReportResult {
  testName: string;
  value: string;
  unit: string | null;
  referenceRange: string | null;
}

export interface OcrReport {
  title: string;
  reportDate: string | null;
  measurementTime?: string;
  source?: 'glucometer' | 'blood-pressure-monitor';
  labName: string | null;
  results: OcrReportResult[];
}

export type OcrModelReply = { type: 'reject' } | { type: 'report'; report: OcrReport };

// Parse the model's content defensively: trim, strip ```code fences```, and
// fall back to the first top-level {...} block. Unusable output is an
// upstream anomaly (502), never silently turned into a fabricated report.
export function parseModelReply(content: string): OcrModelReply {
  const obj = extractJson(content);
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) throw new OcrUpstreamError('bad_model_output');
  const kind = (obj as Record<string, unknown>).kind;
  if (kind === 'reject') return { type: 'reject' };
  if (kind !== 'report') throw new OcrUpstreamError('bad_model_output');
  return { type: 'report', report: sanitizeReport(obj as Record<string, unknown>) };
}

function extractJson(content: string): unknown {
  const trimmed = content.trim();
  const candidates: string[] = [trimmed];
  const fenced = trimmed.replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```$/, '').trim();
  if (fenced !== trimmed) candidates.push(fenced);
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1));
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      // try the next candidate
    }
  }
  throw new OcrUpstreamError('bad_model_output');
}

function clean(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s.length > max ? s.slice(0, max) : s;
}

function cleanRequired(v: unknown, max: number): string {
  return clean(v, max) ?? '';
}

function parseReportDate(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  // A misread future year must not land in the draft (server report schema
  // rejects future dates, which would strand the draft unsaveable).
  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  if (s > todayIst) return null;
  return s;
}

function sanitizeReport(obj: Record<string, unknown>): OcrReport {
  const source = obj.source === 'glucometer' || obj.source === 'blood-pressure-monitor' ? obj.source : undefined;
  const rawResults = Array.isArray(obj.results) ? obj.results : [];
  const results: OcrReportResult[] = [];
  for (const r of rawResults.slice(0, OCR_MAX_RESULTS)) {
    if (typeof r !== 'object' || r === null || Array.isArray(r)) continue;
    const o = r as Record<string, unknown>;
    const testName = clean(o.testName, OCR_MAX_NAME);
    const value = clean(o.value, OCR_MAX_VALUE);
    if (!testName || !value) continue;
    results.push({
      testName,
      value,
      unit: clean(o.unit, OCR_MAX_UNIT),
      referenceRange: source ? null : clean(o.referenceRange, OCR_MAX_RANGE),
    });
  }
  // One device display represents one reading date/time. Never accept a list
  // of same-type measurements collapsed into one timestamp by the model.
  if (source === 'glucometer' && results.length !== 1) throw new OcrUpstreamError('bad_model_output');
  if (source === 'blood-pressure-monitor') {
    const names = results.map((r) => r.testName.toLowerCase());
    if (names.length === 0 || names.length > 3 || new Set(names).size !== names.length) throw new OcrUpstreamError('bad_model_output');
    if (names.includes('blood pressure') && (names.includes('systolic blood pressure') || names.includes('diastolic blood pressure'))) {
      throw new OcrUpstreamError('bad_model_output');
    }
  }
  const time = typeof obj.measurementTime === 'string' ? obj.measurementTime.trim() : '';
  const measurementTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : undefined;
  return {
    title: cleanRequired(obj.title, OCR_MAX_TITLE),
    reportDate: parseReportDate(obj.reportDate),
    ...(source ? { source } : {}),
    ...(measurementTime ? { measurementTime } : {}),
    labName: source ? null : clean(obj.labName, OCR_MAX_NAME),
    results,
  };
}

// ---- OpenCode Go gateway (OpenAI-compatible) ----
export interface OcrExtractRequest {
  mimeType: OcrMimeType;
  /** In-memory data URL for raster images (png/jpeg/webp). */
  dataUrl?: string;
  /** Bounded extracted text for PDF documents. Exactly one of dataUrl/text is set. */
  text?: string;
}

export interface OcrGateway {
  extract(req: OcrExtractRequest): Promise<string>;
}

export interface HttpOcrGatewayConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export class HttpOcrGateway implements OcrGateway {
  private readonly base: string;
  constructor(private readonly cfg: HttpOcrGatewayConfig) {
    this.base = cfg.baseUrl.replace(/\/+$/, '');
  }

  async extract(req: OcrExtractRequest): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OCR_UPSTREAM_TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await fetch(`${this.base}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.cfg.apiKey}`, "x-opencode-session": randomUUID() },
          body: JSON.stringify({
            model: this.cfg.model,
            messages: [
              { role: 'system', content: req.text ? OCR_TEXT_SYSTEM_PROMPT : OCR_SYSTEM_PROMPT },
              req.text
                ? { role: 'user', content: `Structure the following lab-report text into the requested JSON. Only include data actually present in the text.\n\n${req.text}` }
                : {
                    role: 'user',
                    content: [
                      { type: 'text', text: 'Extract the medical report or home medical device reading from this photo.' },
                      { type: 'image_url', image_url: { url: req.dataUrl } },
                    ],
                  },
            ],
          }),
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) throw new OcrUpstreamError('timeout');
        throw new OcrUpstreamError('network_error');
      }
      if (!res.ok) throw new OcrUpstreamError(`http_${res.status}`);
      let data: unknown;
      try {
        data = await res.json();
      } catch {
        throw new OcrUpstreamError('bad_upstream_json');
      }
      const content = (data as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) throw new OcrUpstreamError('empty_model_output');
      return content;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const OCR_SYSTEM_PROMPT = `You extract structured data from photos of medical lab/scan report pages and of home medical device displays.

If the image is NOT a medical report, document page, or medical device display (for example a selfie, meme, handwritten note, or scenery) reply with exactly:
{"kind":"reject"}
and nothing else. Do not act as a general OCR tool for non-medical content.

Otherwise reply with ONLY this minified JSON (no prose, no markdown code fences):
{"kind":"report","source":"lab-report"|"glucometer"|"blood-pressure-monitor","title":string,"reportDate":"YYYY-MM-DD"|null,"measurementTime":"HH:mm"|null,"labName":string|null,"results":[{"testName":string,"value":string,"unit":string|null,"referenceRange":string|null}]}

Rules:
- results: maximum 30 entries; include every test value visible on the page.
- value: print the value exactly as shown on the report; strip thousands separators only (e.g. "12,345" -> "12345"); do not convert units or recalculate.
- unit and referenceRange: copy verbatim from the report; preserve reference ranges exactly, including operators like "<" or ">".
- reportDate: normalize to YYYY-MM-DD. If the printed format is ambiguous between DD/MM and MM/DD, prefer explicit labels (e.g. a spelled-out month); otherwise assume DD/MM/YYYY (Indian).
- measurementTime: normalize the actual measurement time to 24-hour HH:mm only if it is legible and unambiguous; otherwise null. Do not use a report printing or upload time as the measurement time.

Home device photos (glucometer, blood-pressure monitor) — these ARE accepted, never reject them for being a device instead of a paper report:
- Glucometer: source "glucometer". Extract the legible measured value, not the date, memory index or device setting. Copy the visible unit (mg/dL or mmol/L). If an explicit context marker is present, use "Fasting Blood Sugar", "Pre-meal Blood Sugar", "Postprandial Blood Sugar", or "Random Blood Sugar" as appropriate. If the context is not clear, use "Blood Glucose". Never infer it from time of day or value.
- Blood-pressure monitor: source "blood-pressure-monitor". SYS -> testName "Systolic blood pressure", DIA -> "Diastolic blood pressure", PULSE/PR -> "Pulse rate". Extract only the numbers with readable labels; if the device displays a clearly labelled combined pressure like 120/80, use "Blood pressure", preserving the value as shown. Copy units exactly; a shared pressure unit applies to both pressure results. If the unit is not visible or readable, return null.
- Extract one measured device reading per photo. If a memory/history screen lists several readings, only extract a clearly selected or highlighted individual reading; if none is selected, reply reject so the user can take separate photos. Never attach readings from different times to one date or combine pressure values from different measurements.
- For devices, reportDate and measurementTime refer to the selected measurement, and must be null when missing or unreadable. Always use null for referenceRange. No guessed values, units, labels, dates, context or ranges.
- Ignore brand names, buttons, battery icons, averages (AVG) and error codes. If the device shows only an error (e.g. E-1) with no reading, reply reject.
- title for device photos: "Blood glucose reading" or "Blood pressure reading". labName: null.
- All string values must be trimmed. Return valid JSON only.`;

export const OCR_TEXT_SYSTEM_PROMPT = `You structure lab-report TEXT extracted from a medical PDF into JSON. The text is the raw extracted layer of a medical lab/scan report page.

Reply with ONLY this minified JSON (no prose, no markdown code fences):
{"kind":"report","title":string,"reportDate":"YYYY-MM-DD"|null,"labName":string|null,"results":[{"testName":string,"value":string,"unit":string|null,"referenceRange":string|null}]}

Rules:
- results: maximum 30 entries; include every test value present in the text.
- value: print the value exactly as shown in the text; strip thousands separators only (e.g. "12,345" -> "12345"); do not convert units or recalculate.
- unit and referenceRange: copy verbatim from the text; preserve reference ranges exactly, including operators like "<" or ">".
- reportDate: normalize to YYYY-MM-DD. If the printed format is ambiguous between DD/MM and MM/DD, prefer explicit labels (e.g. a spelled-out month); otherwise assume DD/MM/YYYY (Indian lab convention).
- title: a short human label for the panel (e.g. "Complete Blood Count"); must be a string.
- labName: the lab/hospital name if present, otherwise null.
- All string values must be trimmed. Return valid JSON only.`;

// ---- PDF text extraction + medical-content heuristic ----
// One pinned, reviewed pure-JS dependency (pdf-parse@1.1.4, MIT). The parsing
// is memory-only: the PDF bytes are handed to pdf.js directly, no disk, no
// exec, no native builds. Extracted text is used ONLY for the medical gate and
// the bounded structuring call; it is never stored or logged.
// LIMITATION (stated explicitly): pdf-parse@1.1.4 is retained because its
// runtime API (returns { text, numpages, ... }) is verified against this test
// fixture and PGlite/PostgreSQL; replacing it with a newer pdf.js binding was
// not done here so this wave stays dependency-verified and practical. Parser
// work is bounded below (max pages + max text length) and nothing is written
// to disk.
// Static worker program; uploaded bytes are data only. Bound parser CPU time and
// heap separately from the API event loop. Suppress all parser console output.
const PDF_WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
const parse = require(workerData.parser);
parse(new Uint8Array(workerData.bytes), { max: workerData.pages })
 .then(({ text, numpages }) => parentPort.postMessage({
   text: text.length > workerData.textLimit ? '' : text,
   numpages, tooLong: text.length > workerData.textLimit
 }))
 .catch(() => parentPort.postMessage({ failed: true }));
`;

async function parsePdfBounded(bytes: Buffer): Promise<{ text: string; numpages: number }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(PDF_WORKER, {
      eval: true, stdout: true, stderr: true,
      workerData: { parser: require.resolve('pdf-parse/lib/pdf-parse.js'), bytes, pages: OCR_MAX_PDF_PAGES, textLimit: OCR_PDF_TEXT_LIMIT },
      resourceLimits: { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
    });
    worker.stdout?.resume(); worker.stderr?.resume();
    let finished = false;
    const finish = (result?: { text: string; numpages: number }, code = 'bad_request') => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      void worker.terminate().then(() => {
        if (result) resolve(result);
        else reject(new OcrInputError(code === 'pdf_too_long' ? 422 : 400, code));
      });
    };
    const timer = setTimeout(() => finish(), 30000);
    worker.once('message', (result) => {
      if (result.tooLong || result.numpages > OCR_MAX_PDF_PAGES) finish(undefined, 'pdf_too_long');
      else if (result.failed) finish();
      else finish(result);
    });
    worker.once('error', () => finish());
    worker.once('exit', () => { if (!finished) finish(); });
  });
}

export async function extractPdfText(bytes: Buffer): Promise<string> {
  // pdf.js v1/v2 rejects a Node Buffer but accepts a plain Uint8Array view.
  let parsed;
  try {
    parsed = await parsePdfBounded(bytes);
  } catch (error) {
    if (error instanceof OcrInputError) throw error;
    // A PDF that passes magic sniffing but cannot be parsed is a client error.
    throw new OcrInputError(400, 'bad_request');
  }
  // Bound parser work by page count BEFORE chasing text across many pages.
  const numpages = Number(parsed?.numpages ?? 0);
  if (numpages > OCR_MAX_PDF_PAGES) throw new OcrInputError(422, 'pdf_too_long');
  const text = typeof parsed?.text === 'string' ? parsed.text : '';
  const trimmed = text.trim();
  // Scanned/image-only PDFs have no extractable text layer. That is a client
  // unsupported case, NOT a non-medical document: emit a friendly,
  // frontend-recognizable code rather than a mislabeled rejection.
  if (trimmed.length === 0) throw new OcrInputError(422, 'pdf_no_text');
  // No silent truncation: a document longer than the bounded structuring limit
  // is an explicit error, never a silently-incomplete report.
  if (trimmed.length > OCR_PDF_TEXT_LIMIT) throw new OcrInputError(422, 'pdf_too_long');
  return trimmed;
}

// Small medical-content term list for the PDF heuristic. A PDF whose extracted
// text contains none of these is treated as non-medical and rejected without
// calling the model (200 {report:null,rejected:true}).
const MEDICAL_TERMS: readonly string[] = [
  'haemoglobin', 'hemoglobin', 'glucose', 'cholesterol', 'creatinine', 'platelet',
  'haematology', 'hematology', 'biochemistry', 'patient', 'laboratory', 'lab report',
  'mg/dl', 'mg%', 'wbc', 'rbc', 'hba1c', 'thyroid', 'bilirubin', 'sodium', 'potassium',
  'urea', 'urine', 'blood', 'test',
];

export function looksMedical(text: string): boolean {
  const lower = text.toLowerCase();
  return MEDICAL_TERMS.some((t) => lower.includes(t));
}
