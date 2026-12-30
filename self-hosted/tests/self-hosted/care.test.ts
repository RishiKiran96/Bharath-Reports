// WAVE-8 care-center pure-logic tests: mixed glucose units, HbA1c separation,
// date windows, missing/invalid entries, paired blood-pressure handling, and
// trilingual string lookup. Runs under Node's built-in test runner with native
// TypeScript type stripping (Node >= 22.13). No React, no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectBpEntries,
  collectGlucoseEntries,
  collectHba1cEntries,
  groupGlucoseSeries,
  inWindow,
  normalizeGlucoseContext,
  normalizeGlucoseUnit,
  parsePositive,
  summarizeBp,
  summarizeSeries,
  windowCutoff,
} from "../../lib/data/care.ts";
import type { Report, ResultInput } from "../../lib/api/client.ts";
import { setLanguage } from "../../lib/preferences/language.ts";
import { careT } from "../../lib/i18n/care.ts";

// window/localStorage stub for the language helper.
const g = globalThis as unknown as { window?: unknown };

function report(
  id: string,
  reportDate: string,
  results: ResultInput[],
): Report {
  return {
    id,
    personId: "p1",
    title: results.map((r) => r.testName).join(", "),
    reportDate,
    labName: null,
    notes: null,
    results,
    createdAt: reportDate,
    measurementTime: null,
  };
}

// ── Parsing / normalisation ──────────────────────────────────────

test("glucose context aliases normalise to fasting/post-meal/random", () => {
  assert.equal(normalizeGlucoseContext("Fasting Blood Sugar"), "fasting");
  assert.equal(normalizeGlucoseContext("FBS"), "fasting");
  assert.equal(normalizeGlucoseContext("Postprandial Blood Sugar"), "post-meal");
  assert.equal(normalizeGlucoseContext("post-meal glucose"), "post-meal");
  assert.equal(normalizeGlucoseContext("Random Blood Sugar"), "random");
  assert.equal(normalizeGlucoseContext("HbA1c"), null);
  assert.equal(normalizeGlucoseContext(""), null);
  assert.equal(normalizeGlucoseContext(undefined), null);
});

test("glucose units normalise; unknown units are rejected (never mixed)", () => {
  assert.equal(normalizeGlucoseUnit("mg/dL"), "mg/dL");
  assert.equal(normalizeGlucoseUnit("MG/DL"), "mg/dL");
  assert.equal(normalizeGlucoseUnit("mmol/L"), "mmol/L");
  assert.equal(normalizeGlucoseUnit("mmol/l"), "mmol/L");
  assert.equal(normalizeGlucoseUnit("%"), null);
  assert.equal(normalizeGlucoseUnit(""), null);
  assert.equal(normalizeGlucoseUnit(undefined), null);
});

test("parsePositive accepts only finite positive numbers", () => {
  assert.equal(parsePositive("110"), 110);
  assert.equal(parsePositive("6.1"), 6.1);
  assert.equal(parsePositive("0"), null);
  assert.equal(parsePositive("-5"), null);
  assert.equal(parsePositive("abc"), null);
  assert.equal(parsePositive(""), null);
  assert.equal(parsePositive("Infinity"), null);
  assert.equal(parsePositive(null), null);
});

// ── Diabetes collection: mixed units, dates, missing entries ─────

test("collectGlucoseEntries keeps mg/dL and mmol/L in separate series", () => {
  const reports = [
    report("r1", "2026-09-01", [{ testName: "Fasting Blood Sugar", value: "108", unit: "mg/dL" }]),
    report("r2", "2026-09-03", [{ testName: "Fasting Blood Sugar", value: "6.0", unit: "mmol/L" }]),
    report("r3", "2026-09-05", [{ testName: "FBS", value: "102", unit: "mg/dl" }]),
  ];
  const entries = collectGlucoseEntries(reports);
  const series = groupGlucoseSeries(entries);
  assert.equal(entries.length, 3);
  assert.equal(series.length, 2);
  const byUnit = Object.fromEntries(series.map((s) => [s.unit, s.entries.length]));
  assert.equal(byUnit["mg/dL"], 2);
  assert.equal(byUnit["mmol/L"], 1);
  // Entries sorted oldest → newest within series.
  const mgdl = series.find((s) => s.unit === "mg/dL")!.entries;
  assert.deepEqual(mgdl.map((e) => e.date), ["2026-09-01", "2026-09-05"]);
  // Units never share a series: key includes unit.
  assert.ok(series.every((s) => s.entries.every((e) => e.unit === s.unit)));
});

test("glucose from an unlabelled meter has its own series, apart from explicit random readings", () => {
  const entries = collectGlucoseEntries([
    report("meter", "2026-09-01", [{ testName: "Blood Glucose", value: "105", unit: "mg/dL" }]),
    report("random", "2026-09-01", [{ testName: "Random Blood Sugar", value: "107", unit: "mg/dL" }]),
    report("pre", "2026-09-01", [{ testName: "Pre-meal Blood Sugar", value: "110", unit: "mg/dL" }]),
  ]);
  const groups = groupGlucoseSeries(entries);
  assert.deepEqual(groups.map((g) => g.context), ["unspecified", "random", "pre-meal"]);
  assert.equal(normalizeGlucoseContext("Glucose"), "unspecified");
});

test("collectGlucoseEntries skips results missing unit, context or value", () => {
  const reports = [
    report("r1", "2026-09-01", [
      { testName: "Fasting Blood Sugar", value: "108" }, // no unit → skipped
      { testName: "Fasting Blood Sugar", value: "abc", unit: "mg/dL" }, // bad value → skipped
      { testName: "Random Blood Sugar", value: "0", unit: "mg/dL" }, // non-positive → skipped
      { testName: "Fasting glucose", value: "99", unit: "mmol/L" }, // kept
    ]),
  ];
  const entries = collectGlucoseEntries(reports);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].value, 99);
  assert.equal(entries[0].unit, "mmol/L");
});

test("HbA1c is a separate series and never mixes with glucose", () => {
  const reports = [
    report("r1", "2026-09-01", [
      { testName: "HbA1c", value: "5.9", unit: "%" },
      { testName: "Fasting Blood Sugar", value: "110", unit: "mg/dL" },
    ]),
    report("r2", "2026-09-04", [{ testName: "Hemoglobin A1c", value: "6.2", unit: "%" }]),
  ];
  const hba1c = collectHba1cEntries(reports);
  const glucose = collectGlucoseEntries(reports);
  assert.equal(hba1c.length, 2);
  assert.deepEqual(hba1c.map((e) => e.value), [5.9, 6.2]);
  assert.equal(glucose.length, 1);
  const series = groupGlucoseSeries(glucose);
  assert.equal(series.length, 1);
  assert.ok(!series[0].key.includes("%"));
});

test("summaries show latest, count, date and change vs previous comparable", () => {
  const entries = collectGlucoseEntries([
    report("r1", "2026-09-01", [{ testName: "Fasting Blood Sugar", value: "120", unit: "mg/dL" }]),
    report("r2", "2026-09-03", [{ testName: "Fasting Blood Sugar", value: "110", unit: "mg/dL" }]),
    report("r3", "2026-09-06", [{ testName: "FBS", value: "104", unit: "mg/dL" }]),
  ]);
  const s = summarizeSeries(entries, (e) => e.value);
  assert.equal(s.latest, 104);
  assert.equal(s.latestDate, "2026-09-06");
  assert.equal(s.previous, 110);
  assert.equal(s.change, -6);
  assert.equal(s.count, 3);
  // Single reading → no change.
  const one = summarizeSeries(entries.slice(0, 1), (e) => e.value);
  assert.equal(one.change, null);
  assert.equal(one.previous, null);
  // Empty series.
  const empty = summarizeSeries([], (e: { value: number }) => e.value);
  assert.equal(empty.latest, null);
  assert.equal(empty.count, 0);
});

// ── Blood pressure: paired readings, optional pulse, invalid pairs ──

test("paired systolic/diastolic with optional pulse form one entry", () => {
  const reports = [
    report("bp1", "2026-09-02", [
      { testName: "Systolic blood pressure", value: "122", unit: "mmHg" },
      { testName: "Diastolic blood pressure", value: "78", unit: "mmHg" },
      { testName: "Pulse rate", value: "72", unit: "bpm" },
    ]),
    report("bp2", "2026-09-05", [
      { testName: "Systolic blood pressure", value: "118", unit: "mmHg" },
      { testName: "Diastolic blood pressure", value: "76", unit: "mmHg" },
    ]),
  ];
  const entries = collectBpEntries(reports);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].pulse, 72);
  assert.equal(entries[1].pulse, null);
  const s = summarizeBp(entries);
  assert.equal(s.count, 2);
  assert.equal(s.latest!.systolic, 118);
  assert.equal(s.latest!.diastolic, 76);
  assert.equal(s.systolicChange, -4);
  assert.equal(s.diastolicChange, -2);
});

test("device BP readings work in either result order and in combined form", () => {
  const entries = collectBpEntries([
    report("reversed", "2026-09-02", [
      { testName: "Pulse rate", value: "72", unit: "/min" },
      { testName: "Diastolic blood pressure", value: "78", unit: "mm Hg" },
      { testName: "Systolic blood pressure", value: "122", unit: "mm Hg" },
    ]),
    report("combined", "2026-09-03", [
      { testName: "Blood pressure", value: "120/80", unit: "mmHg" },
      { testName: "Pulse rate", value: "74", unit: "bpm" },
    ]),
    report("zero", "2026-09-03", [{ testName: "Blood pressure", value: "120/00", unit: "mmHg" }]),
  ]);
  assert.deepEqual(entries.map((entry) => [entry.systolic, entry.diastolic, entry.pulse]), [[122, 78, 72], [120, 80, 74]]);
  assert.deepEqual(entries.map((entry) => [entry.systolicIndex, entry.diastolicIndex, entry.pulseIndex]), [[2, 1, 0], [0, 0, 1]]);
});

test("reports missing one side of the pair, or with systolic<=diastolic, are skipped", () => {
  const reports = [
    report("bad1", "2026-09-01", [{ testName: "Systolic blood pressure", value: "120", unit: "mmHg" }]),
    report("bad2", "2026-09-02", [
      { testName: "Systolic blood pressure", value: "70", unit: "mmHg" },
      { testName: "Diastolic blood pressure", value: "110", unit: "mmHg" },
    ]),
    report("bad3", "2026-09-03", [
      { testName: "Systolic blood pressure", value: "abc", unit: "mmHg" },
      { testName: "Diastolic blood pressure", value: "80", unit: "mmHg" },
    ]),
    report("good", "2026-09-04", [
      { testName: "Systolic blood pressure", value: "126", unit: "mmHg" },
      { testName: "Diastolic blood pressure", value: "84", unit: "mmHg" },
    ]),
  ];
  const entries = collectBpEntries(reports);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].systolic, 126);
  assert.equal(entries[0].pulse, null);
});

// ── Time windows ─────────────────────────────────────────────────

test("window filter keeps only entries inside the range; 'all' keeps everything", () => {
  const today = "2026-09-10";
  const entries = [
    { date: "2026-06-01", value: 1 },
    { date: "2026-08-20", value: 2 }, // within 30 days? 2026-08-12 cutoff → yes
    { date: "2026-09-01", value: 3 },
    { date: "2026-09-25", value: 4 }, // future relative to today → filtered out
  ];
  assert.equal(windowCutoff(30, today), "2026-08-12");
  assert.equal(windowCutoff(90, today), "2026-06-13");
  assert.equal(windowCutoff(null, today), null);
  assert.equal(inWindow(entries, null, today).length, 4);
  assert.equal(inWindow(entries, 90, today).length, 2);
  assert.equal(inWindow(entries, 30, today).length, 2);
});

test("missing-date style entries (empty date) fall outside any fixed window", () => {
  const entries = [{ date: "", value: 9 }];
  assert.equal(inWindow(entries, 30, "2026-09-10").length, 0);
  assert.equal(inWindow(entries, null, "2026-09-10").length, 1);
});

// ── i18n ─────────────────────────────────────────────────────────

test("careT falls back to English for missing translations and interpolates vars", () => {
  g.window = { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
  try {
    setLanguage("en");
    assert.equal(careT("care.window.30"), "30 days");
    assert.equal(careT("care.count", { count: 4 }), "4 readings in this range");
    assert.equal(careT("care.no.such.key"), "care.no.such.key");

    setLanguage("te");
    assert.notEqual(careT("care.title.diabetes"), "care.title.diabetes");
    assert.equal(careT("care.count", { count: 2 }).includes("2"), true);

    setLanguage("kn");
    assert.notEqual(careT("care.title.hypertension"), "care.title.hypertension");

    // Unknown language falls back to English via the helper's default.
    setLanguage("te");
  } finally {
    setLanguage("en");
    delete g.window;
  }
});

test("glucose context label asks when the reading was taken in all languages", () => {
  g.window = { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
  try {
    setLanguage("en");
    assert.equal(
      careT("care.form.context"),
      "When was this reading taken? (for example, before or after a meal)",
    );
    setLanguage("te");
    assert.notEqual(careT("care.form.context"), "గ్లూకోస్ సందర్భం");
    assert.ok(careT("care.form.context").includes("?"));
    setLanguage("kn");
    assert.notEqual(careT("care.form.context"), "ಗ್ಲೂಕೋಸ್ ಸಂದರ್ಭ");
    assert.ok(careT("care.form.context").includes("?"));
  } finally {
    setLanguage("en");
    delete g.window;
  }
});
