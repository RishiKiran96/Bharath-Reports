// SPDX-License-Identifier: AGPL-3.0-only
// Pure grouping / filtering / summary helpers for the WAVE-8 care centers
// (diabetes + hypertension tabs). No React, no network, no persistence — the
// component saves through the parent's onSave (existing report API) and this
// module only classifies/group the Report[] the parent already loaded.
//
// Medical safety rules encoded here:
// - Glucose series NEVER mix mg/dL and mmol/L (separate series per unit).
// - HbA1c (%) is always its own series, never mixed with glucose values.
// - Blood pressure requires a paired systolic + diastolic (mmHg) result in
//   the same report; pulse (bpm) is optional and only shown when present.
// - No reference ranges or diagnostic flags are invented here. Values are
//   observations only.

import type { Report } from "@/lib/api/client";

export type GlucoseContext = "fasting" | "pre-meal" | "post-meal" | "random";

/** Canonical (English) test names written into saved reports. */
export const GLUCOSE_TEST_NAMES: Record<GlucoseContext, string> = {
  fasting: "Fasting Blood Sugar",
  "pre-meal": "Pre-meal Blood Sugar",
  "post-meal": "Postprandial Blood Sugar",
  random: "Random Blood Sugar",
};
export const HBA1C_TEST_NAME = "HbA1c";
export const SYSTOLIC_TEST_NAME = "Systolic blood pressure";
export const DIASTOLIC_TEST_NAME = "Diastolic blood pressure";
export const PULSE_TEST_NAME = "Pulse rate";

export const GLUCOSE_UNITS = ["mg/dL", "mmol/L"] as const;
export const HBA1C_UNIT = "%";
export const BP_UNIT = "mmHg";
export const PULSE_UNIT = "bpm";

/** Lowercase alias tables for recognising existing report results. */
const GLUCOSE_ALIASES: Record<GlucoseContext, string[]> = {
  fasting: ["fasting blood sugar", "fasting blood glucose", "fasting glucose", "fbg", "fbs"],
  "pre-meal": ["pre-meal blood sugar", "pre meal blood sugar", "pre-meal glucose", "pre meal glucose", "preprandial blood sugar", "preprandial glucose"],
  "post-meal": ["postprandial blood sugar", "postprandial glucose", "post-meal glucose", "post meal glucose", "ppbs", "pp2", "2h pp"],
  random: ["random blood sugar", "random glucose", "casual glucose", "rbs"],
};
const HBA1C_ALIASES = ["hba1c", "hemoglobin a1c", "haemoglobin a1c", "glycated hemoglobin", "glycated haemoglobin", "a1c"];
const SYSTOLIC_ALIASES = ["systolic", "systolic blood pressure", "systolic bp"];
const DIASTOLIC_ALIASES = ["diastolic", "diastolic blood pressure", "diastolic bp"];
const PULSE_ALIASES = ["pulse", "pulse rate", "heart rate", "hr", "bpm"];

export function normalizeGlucoseUnit(raw: string | undefined | null): "mg/dL" | "mmol/L" | null {
  const u = (raw ?? "").trim().toLowerCase();
  if (u === "mg/dl") return "mg/dL";
  if (u === "mmol/l") return "mmol/L";
  return null;
}

export function normalizeGlucoseContext(raw: string | undefined | null): GlucoseContext | null {
  const n = (raw ?? "").trim().toLowerCase();
  if (!n) return null;
  for (const ctx of ["fasting", "pre-meal", "post-meal", "random"] as const) {
    if (GLUCOSE_ALIASES[ctx].some((a) => n === a)) return ctx;
  }
  return null;
}

function isHba1cName(raw: string): boolean {
  const n = raw.trim().toLowerCase();
  return HBA1C_ALIASES.some((a) => n === a);
}

function matchAlias(raw: string, aliases: string[]): boolean {
  const n = raw.trim().toLowerCase();
  return aliases.some((a) => n === a);
}

/** Parse a positive finite numeric result value; null otherwise. */
export function parsePositive(value: string | undefined | null): number | null {
  if (value == null) return null;
  const n = Number(String(value).trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** HH:mm 24-hour clock string, or null when unknown/invalid. */
export function normalizeTime(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(raw.trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

/** True when two ISO dates (or composite sort keys) order a before b. */
function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Stable ordering key: date, then explicit measurement time (HH:mm) when the
 * report has one. Readings without a stored time never get one inferred from
 * createdAt — they keep their relative position, after same-date timed
 * readings, in original report order.
 */
export function sortKey(date: string, measurementTime: string | null, tiebreak = ""): string {
  return `${date}|${measurementTime ?? "~"}|${tiebreak}`;
}

function sortByDateAndTime<T extends { date: string; time: string | null; seq: number }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const d = compareKeys(a.date, b.date);
    if (d !== 0) return d;
    const t = compareKeys(a.time ?? "~", b.time ?? "~");
    if (t !== 0) return t;
    return a.seq - b.seq; // stable fallback: original report/result order
  });
}

export type GlucoseEntry = {
  reportId: string;
  resultIndex: number;
  date: string;
  /** Explicit measurement time (HH:mm) when the report stores one; else null. */
  time: string | null;
  context: GlucoseContext;
  unit: "mg/dL" | "mmol/L";
  value: number;
  /** Stable ordering sequence (report order, then result index). */
  seq: number;
};

export type Hba1cEntry = {
  reportId: string;
  resultIndex: number;
  date: string;
  time: string | null;
  value: number;
  seq: number;
};

export type BpEntry = {
  reportId: string;
  date: string;
  time: string | null;
  systolic: number;
  diastolic: number;
  /** Optional pulse (bpm) captured in the same reading. */
  pulse: number | null;
  /** Result indices of the systolic/diastolic/pulse results (pulse = null). */
  systolicIndex: number;
  diastolicIndex: number;
  pulseIndex: number | null;
  seq: number;
};

/** Glucose readings, sorted oldest → newest. One result = one entry. */
export function collectGlucoseEntries(reports: Report[]): GlucoseEntry[] {
  const out: GlucoseEntry[] = [];
  for (const r of [...reports].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const time = normalizeTime(r.measurementTime);
    r.results.forEach((res, i) => {
      const context = normalizeGlucoseContext(res.testName);
      const unit = normalizeGlucoseUnit(res.unit);
      const value = parsePositive(res.value);
      if (context && unit && value !== null) {
        out.push({ reportId: r.id, resultIndex: i, date: r.reportDate, time, context, unit, value, seq: out.length });
      }
    });
  }
  return sortByDateAndTime(out);
}

/** HbA1c readings (%), sorted oldest → newest. Never mixed with glucose. */
export function collectHba1cEntries(reports: Report[]): Hba1cEntry[] {
  const out: Hba1cEntry[] = [];
  for (const r of [...reports].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const time = normalizeTime(r.measurementTime);
    r.results.forEach((res, i) => {
      if (!isHba1cName(res.testName) || res.unit?.trim() !== "%") return;
      const value = parsePositive(res.value);
      if (value !== null) out.push({ reportId: r.id, resultIndex: i, date: r.reportDate, time, value, seq: out.length });
    });
  }
  return sortByDateAndTime(out);
}

/**
 * Paired blood-pressure readings. A report contributes at most one reading:
 * both systolic and diastolic must be positive numbers and systolic must be
 * greater than diastolic. Pulse is optional (same report, bpm). Reports
 * missing one side of the pair are skipped (visible in All Reports instead).
 */
export function collectBpEntries(reports: Report[]): BpEntry[] {
  const out: BpEntry[] = [];
  for (const r of [...reports].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const time = normalizeTime(r.measurementTime);
    let systolic: number | null = null;
    let diastolic: number | null = null;
    let pulse: number | null = null;
    let systolicIndex = -1;
    let diastolicIndex = -1;
    let pulseIndex: number | null = null;
    r.results.forEach((res, i) => {
      const name = res.testName.toLowerCase();
      const unit = res.unit?.trim().toLowerCase();
      if (systolic === null && unit === "mmhg" && matchAlias(name, SYSTOLIC_ALIASES)) {
        systolic = parsePositive(res.value);
        systolicIndex = i;
      } else if (diastolic === null && unit === "mmhg" && matchAlias(name, DIASTOLIC_ALIASES)) {
        diastolic = parsePositive(res.value);
        diastolicIndex = i;
      } else if (pulse === null && unit === "bpm" && matchAlias(name, PULSE_ALIASES)) {
        pulse = parsePositive(res.value);
        pulseIndex = i;
      }
    });
    if (systolic !== null && diastolic !== null && systolic > diastolic) {
      out.push({
        reportId: r.id,
        date: r.reportDate,
        time,
        systolic,
        diastolic,
        pulse,
        systolicIndex,
        diastolicIndex,
        pulseIndex,
        seq: out.length,
      });
    }
  }
  return sortByDateAndTime(out);
}

// ── Editing: preserve unrelated results ─────────────────────────

/** One edited/added result inside an existing report. */
export type CareResultInput = {
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
};

/**
 * Replace results at specific indices of an existing report while keeping
 * every other result (names, units, reference ranges, values) untouched —
 * a mixed report never collapses to only the edited measurement.
 * `removeIndexes` drops results (by original index, e.g. a cleared optional
 * pulse); remaining indices are preserved. Indices >= results.length append.
 */
export function withReplacedResults(
  report: Report,
  replacements: Array<{ index: number; result: CareResultInput }>,
  removeIndexes: number[] = [],
): CareResultInput[] {
  const removed = new Set(removeIndexes);
  const byIndex = new Map(replacements.map((r) => [r.index, r.result]));
  const out: CareResultInput[] = report.results
    .map((res, i) => ({ res, i }))
    .filter(({ i }) => !removed.has(i))
    .map(({ res, i }) => {
      const repl = byIndex.get(i);
      if (repl) {
        return {
          testName: repl.testName,
          value: repl.value,
          unit: repl.unit ?? res.unit ?? undefined,
          referenceRange: repl.referenceRange ?? res.referenceRange ?? undefined,
        };
      }
      return {
        testName: res.testName,
        value: res.value,
        unit: res.unit ?? undefined,
        referenceRange: res.referenceRange ?? undefined,
      };
    });
  for (const r of [...replacements].sort((a, b) => a.index - b.index)) {
    if (r.index >= report.results.length) out.push({ ...r.result });
  }
  return out;
}

/** Title / date / time of an existing report, reused as update defaults. */
export function baseUpdateFields(report: Report): {
  title: string;
  reportDate: string;
  measurementTime?: string;
  labName?: string;
  notes?: string;
} {
  const time = normalizeTime(report.measurementTime);
  return { title: report.title, reportDate: report.reportDate, ...(time?{measurementTime:time}:{}), ...(report.labName!==null?{labName:report.labName}:{}), ...(report.notes!==null?{notes:report.notes}:{}) };
}

// ── Time windows ─────────────────────────────────────────────────

export type CareWindow = 30 | 90 | null; // days, or null = all

export const CARE_WINDOWS: CareWindow[] = [30, 90, null];

export function windowCutoff(window: CareWindow, todayIso: string): string | null {
  if (window === null) return null;
  const d = new Date(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() - window + 1);
  return d.toISOString().slice(0, 10);
}

export function inWindow<T extends { date: string }>(entries: T[], window: CareWindow, todayIso: string): T[] {
  const cutoff = windowCutoff(window, todayIso);
  if (cutoff === null) return entries;
  return entries.filter((e) => e.date >= cutoff && e.date <= todayIso);
}

// ── Series grouping (diabetes) ───────────────────────────────────

export type GlucoseSeries = {
  key: string; // `${context}:${unit}` — units never mix across a series
  context: GlucoseContext;
  unit: "mg/dL" | "mmol/L";
  entries: GlucoseEntry[];
};

/**
 * Group glucose entries into comparable series (same context AND same unit).
 * mg/dL and mmol/L are never combined; HbA1c lives in its own series.
 */
export function groupGlucoseSeries(entries: GlucoseEntry[]): GlucoseSeries[] {
  const map = new Map<string, GlucoseSeries>();
  for (const e of entries) {
    const key = `${e.context}:${e.unit}`;
    let s = map.get(key);
    if (!s) {
      s = { key, context: e.context, unit: e.unit, entries: [] };
      map.set(key, s);
    }
    s.entries.push(e);
  }
  return [...map.values()];
}

// ── Summaries ────────────────────────────────────────────────────

export type SeriesSummary = {
  count: number;
  latest: number | null;
  latestDate: string | null;
  previous: number | null;
  /** latest − previous across comparable readings; null without a previous. */
  change: number | null;
};

/** Summary over one comparable series (entries must share unit/context). */
export function summarizeSeries<T extends { date: string }>(
  entries: T[],
  valueOf: (e: T) => number,
): SeriesSummary {
  if (entries.length === 0) {
    return { count: 0, latest: null, latestDate: null, previous: null, change: null };
  }
  const last = entries[entries.length - 1];
  const prev = entries.length > 1 ? entries[entries.length - 2] : null;
  const latest = valueOf(last);
  const previous = prev ? valueOf(prev) : null;
  return {
    count: entries.length,
    latest,
    latestDate: last.date,
    previous,
    change: previous !== null ? latest - previous : null,
  };
}

/** Change in systolic between the two most recent paired readings. */
export function summarizeBp(entries: BpEntry[]): {
  count: number;
  latest: BpEntry | null;
  previous: BpEntry | null;
  systolicChange: number | null;
  diastolicChange: number | null;
} {
  if (entries.length === 0) {
    return { count: 0, latest: null, previous: null, systolicChange: null, diastolicChange: null };
  }
  const latest = entries[entries.length - 1];
  const previous = entries.length > 1 ? entries[entries.length - 2] : null;
  return {
    count: entries.length,
    latest,
    previous,
    systolicChange: previous ? latest.systolic - previous.systolic : null,
    diastolicChange: previous ? latest.diastolic - previous.diastolic : null,
  };
}

/** Format a signed change as a plain observation string part (no diagnosis). */
export function formatChange(change: number, unit: string, decimals = 0): string {
  const rounded = Number(change.toFixed(decimals));
  if (rounded === 0) return `unchanged (${unit})`;
  return `${rounded > 0 ? "+" : ""}${rounded} ${unit}`;
}
