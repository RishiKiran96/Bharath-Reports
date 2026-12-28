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

export type GlucoseContext = "fasting" | "pre-meal" | "post-meal" | "random" | "unspecified";

/** Canonical (English) test names written into saved reports. */
export const GLUCOSE_TEST_NAMES: Record<GlucoseContext, string> = {
  fasting: "Fasting Blood Sugar",
  "pre-meal": "Pre-meal Blood Sugar",
  "post-meal": "Postprandial Blood Sugar",
  random: "Random Blood Sugar",
  unspecified: "Blood Glucose",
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
  fasting: ["fasting blood sugar", "fasting blood glucose", "fasting glucose", "fbg", "fbs", "fpg", "fasting plasma glucose", "blood glucose fasting"],
  "pre-meal": ["pre-meal blood sugar", "pre meal blood sugar", "pre-meal glucose", "pre meal glucose", "preprandial blood sugar", "preprandial glucose"],
  "post-meal": ["postprandial blood sugar", "postprandial glucose", "post-meal glucose", "post meal glucose", "ppbs", "pp2", "2h pp"],
  random: ["random blood sugar", "random glucose", "casual glucose", "rbs", "blood glucose random"],
  unspecified: ["blood glucose", "glucose", "blood sugar", "blood glucose reading", "glucometer reading", "blood glucose context unknown"],
};
const HBA1C_ALIASES = ["hba1c", "hemoglobin a1c", "haemoglobin a1c", "glycated hemoglobin", "glycated haemoglobin", "glycosylated hemoglobin", "glycosylated haemoglobin", "a1c"];
const SYSTOLIC_ALIASES = ["systolic", "systolic blood pressure", "systolic bp", "sbp", "sys"];
const DIASTOLIC_ALIASES = ["diastolic", "diastolic blood pressure", "diastolic bp", "dbp", "dia"];
const PULSE_ALIASES = ["pulse", "pulse rate", "heart rate", "hr", "bpm", "pr", "pul"];
const BP_COMBINED_ALIASES = ["blood pressure", "bp", "blood pressure reading", "systolic/diastolic blood pressure"];

/**
 * Tolerant name normalization for matching lab wordings: lowercase, strip
 * punctuation (commas/parens/hyphens/dots), collapse whitespace. Matching is
 * exact-normalized OR token-set equality (word-order-insensitive), so
 * "Glucose, Fasting" and "Blood Glucose (Random)" still classify, while
 * substring false positives ("Fasting Insulin") do not.
 */
function normalizeName(raw: string): string {
  return raw.trim().toLowerCase().replace(/[(),\-–—]/g, " ").replace(/\s+/g, " ").trim().replace(/\.+$/, "").trim();
}

function nameTokenKey(normalized: string): string {
  return normalized.split(" ").filter(Boolean).sort().join(" ");
}

/** Unit key with spaces/dots removed: "mg / dL.", "mm Hg" -> comparable keys. */
function unitKey(raw: string | undefined | null): string {
  return (raw ?? "").trim().toLowerCase().replace(/[\s.]+/g, "");
}

export function normalizeGlucoseUnit(raw: string | undefined | null): "mg/dL" | "mmol/L" | null {
  const u = unitKey(raw);
  if (u === "mg/dl") return "mg/dL";
  if (u === "mmol/l") return "mmol/L";
  return null;
}

export function normalizeGlucoseContext(raw: string | undefined | null): GlucoseContext | null {
  if (!raw?.trim()) return null;
  for (const ctx of ["fasting", "pre-meal", "post-meal", "random", "unspecified"] as const) {
    if (GLUCOSE_ALIASES[ctx].some((a) => nameMatches(raw, a))) return ctx;
  }
  return null;
}

function nameMatches(raw: string, alias: string): boolean {
  const n = normalizeName(raw);
  const a = normalizeName(alias);
  return n === a || nameTokenKey(n) === nameTokenKey(a);
}

function isHba1cName(raw: string): boolean {
  return HBA1C_ALIASES.some((a) => nameMatches(raw, a));
}

function matchAlias(raw: string, aliases: string[]): boolean {
  return aliases.some((a) => nameMatches(raw, a));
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
      const uk = unitKey(res.unit);
      if (!isHba1cName(res.testName) || !(uk === "%" || uk === "percent")) return;
      const value = parsePositive(res.value);
      if (value !== null) out.push({ reportId: r.id, resultIndex: i, date: r.reportDate, time, value, seq: out.length });
    });
  }
  return sortByDateAndTime(out);
}

/**
 * Paired blood-pressure readings. Every systolic/diastolic pair in a report
 * contributes one reading (morning+evening panels chart both), including a
 * combined "120/80" result. Both sides must be positive numbers and systolic
 * must be greater than diastolic. Pulse is optional (same report, bpm) and
 * attaches to its pair, including a pulse listed before the pressure values.
 * Unpaired sides are skipped (visible in
 * All Reports instead).
 */
export function collectBpEntries(reports: Report[]): BpEntry[] {
  const out: BpEntry[] = [];
  for (const r of [...reports].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const time = normalizeTime(r.measurementTime);
    type PendingResult = { value: number; index: number };
    let pendingSystolic: PendingResult | null = null;
    let pendingDiastolic: PendingResult | null = null;
    let pendingPulse: PendingResult | null = null;
    let lastEntry: BpEntry | null = null;
    const emit = (systolic: number, diastolic: number, systolicIndex: number, diastolicIndex: number) => {
      lastEntry = null;
      const pulse = pendingPulse;
      pendingPulse = null;
      if (!(systolic > diastolic && diastolic > 0)) return;
      lastEntry = {
        reportId: r.id,
        date: r.reportDate,
        time,
        systolic,
        diastolic,
        pulse: pulse?.value ?? null,
        systolicIndex,
        diastolicIndex,
        pulseIndex: pulse?.index ?? null,
        seq: out.length,
      };
      out.push(lastEntry);
    };
    const emitPendingPair = () => {
      if (!pendingSystolic || !pendingDiastolic) return;
      emit(pendingSystolic.value, pendingDiastolic.value, pendingSystolic.index, pendingDiastolic.index);
      pendingSystolic = null;
      pendingDiastolic = null;
    };
    r.results.forEach((res, i) => {
      const uk = unitKey(res.unit);
      const bpUnitOk = uk === "mmhg";
      // Combined "120/80" result under a blood-pressure name.
      const combined = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(res.value.trim());
      if (combined && bpUnitOk && matchAlias(res.testName, BP_COMBINED_ALIASES)) {
        pendingSystolic = null;
        pendingDiastolic = null;
        emit(Number(combined[1]), Number(combined[2]), i, i);
        return;
      }
      if (bpUnitOk && matchAlias(res.testName, SYSTOLIC_ALIASES)) {
        lastEntry = null;
        const v = parsePositive(res.value);
        pendingSystolic = v !== null ? { value: v, index: i } : null;
        if (v === null) pendingDiastolic = null;
        emitPendingPair();
      } else if (bpUnitOk && matchAlias(res.testName, DIASTOLIC_ALIASES)) {
        lastEntry = null;
        const v = parsePositive(res.value);
        pendingDiastolic = v !== null ? { value: v, index: i } : null;
        if (v === null) pendingSystolic = null;
        emitPendingPair();
      } else if (["bpm", "/min", "1/min", "beats/min", "beats/minute", "b/min"].includes(uk) && matchAlias(res.testName, PULSE_ALIASES)) {
        const v = parsePositive(res.value);
        if (v !== null) {
          if (lastEntry && lastEntry.pulse === null) {
            lastEntry.pulse = v;
            lastEntry.pulseIndex = i;
          } else {
            pendingPulse = { value: v, index: i };
          }
        }
      }
    });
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
