// WAVE-9 care update tests: pre-meal context, measurementTime ordering (no
// inference from createdAt), edit-in-place result preservation (mixed reports
// never collapse), and new trilingual strings. Node test runner, TS stripping.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  baseUpdateFields,
  collectGlucoseEntries,
  GLUCOSE_TEST_NAMES,
  groupGlucoseSeries,
  normalizeGlucoseContext,
  normalizeTime,
  summarizeSeries,
  withReplacedResults,
  type CareResultInput,
} from "../../lib/data/care.ts";
import type { Report, ResultInput } from "../../lib/api/client.ts";
import { setLanguage } from "../../lib/preferences/language.ts";
import { careT } from "../../lib/i18n/care.ts";

const g = globalThis as unknown as { window?: unknown };

test("clearing an early pulse preserves exactly one BP pair",()=>{
 const r=report("bp","2026-09-01",[{testName:"Pulse rate",value:"72",unit:"bpm"},{testName:"Systolic blood pressure",value:"120",unit:"mmHg"},{testName:"Diastolic blood pressure",value:"80",unit:"mmHg"}]);
 const next=withReplacedResults(r,[{index:1,result:{testName:"Systolic blood pressure",value:"125",unit:"mmHg"}},{index:2,result:{testName:"Diastolic blood pressure",value:"82",unit:"mmHg"}}],[0]);
 assert.equal(next.length,2);assert.deepEqual(next.map(x=>x.value),["125","82"]);
});
test("care edits keep lab details and notes from a mixed report",()=>{
 const r={...report("mixed","2026-09-01",[{testName:"HbA1c",value:"5.65",unit:"%"}]),labName:"Example lab",notes:"Preserve this note"};
 const base=baseUpdateFields(r);assert.equal(base.labName,"Example lab");assert.equal(base.notes,"Preserve this note");
});

function report(
  id: string,
  reportDate: string,
  results: ResultInput[],
  measurementTime?: string,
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
    measurementTime: measurementTime ?? null,
  };
}

// ── Pre-meal context ─────────────────────────────────────────────

test("pre-meal context is recognised with canonical name Pre-meal Blood Sugar", () => {
  assert.equal(normalizeGlucoseContext("Pre-meal Blood Sugar"), "pre-meal");
  assert.equal(normalizeGlucoseContext("pre meal glucose"), "pre-meal");
  assert.equal(normalizeGlucoseContext("Preprandial Glucose"), "pre-meal");
  assert.equal(GLUCOSE_TEST_NAMES["pre-meal"], "Pre-meal Blood Sugar");
  // Pre-meal is its own series, never merged with fasting.
  const entries = collectGlucoseEntries([
    report("r1", "2026-09-01", [{ testName: "Fasting Blood Sugar", value: "110", unit: "mg/dL" }]),
    report("r2", "2026-09-01", [{ testName: "Pre-meal Blood Sugar", value: "130", unit: "mg/dL" }], "12:30"),
  ]);
  const series = groupGlucoseSeries(entries);
  assert.equal(series.length, 2);
  assert.ok(series.some((s) => s.context === "pre-meal"));
});

// ── measurementTime ordering (no inference) ──────────────────────

test("same-day readings order by stored time; untimed readings keep report order", () => {
  // r1 created earlier in the day list but has an EARLIER stored time;
  // r3 has no time and must not inherit any inferred time from createdAt.
  const reports = [
    report("r1", "2026-09-01", [{ testName: "Random Blood Sugar", value: "100", unit: "mg/dL" }], "08:00"),
    report("r3", "2026-09-01", [{ testName: "Random Blood Sugar", value: "140", unit: "mg/dL" }]),
    report("r2", "2026-09-01", [{ testName: "Random Blood Sugar", value: "120", unit: "mg/dL" }], "14:00"),
  ];
  const entries = collectGlucoseEntries(reports);
  assert.deepEqual(
    entries.map((e) => e.reportId),
    ["r1", "r2", "r3"], // 08:00 < 14:00 < untimed (kept in report order)
  );
  assert.equal(entries[2].time, null);
  // Latest summary picks the untimed last entry of the day.
  const s = summarizeSeries(entries, (e) => e.value);
  assert.equal(s.latest, 140);
  assert.equal(s.latestDate, "2026-09-01");
});

test("normalizeTime accepts only HH:mm 24-hour strings", () => {
  assert.equal(normalizeTime("08:05"), "08:05");
  assert.equal(normalizeTime("23:59"), "23:59");
  assert.equal(normalizeTime("24:00"), null);
  assert.equal(normalizeTime("8:05"), null);
  assert.equal(normalizeTime("08:05pm"), null);
  assert.equal(normalizeTime(""), null);
  assert.equal(normalizeTime(null), null);
  assert.equal(normalizeTime(undefined), null);
});

// ── Editing: preserve unrelated results ──────────────────────────

test("withReplacedResults replaces only the edited index and preserves the rest", () => {
  const r = report("r1", "2026-09-01", [
    { testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13-17" },
    { testName: "Fasting Blood Sugar", value: "108", unit: "mg/dL" },
    { testName: "Cholesterol", value: "180", unit: "mg/dL" },
  ]);
  const results: CareResultInput[] = withReplacedResults(r, [
    { index: 1, result: { testName: "Fasting Blood Sugar", value: "112", unit: "mg/dL" } },
  ]);
  assert.equal(results.length, 3); // mixed report never collapses
  assert.equal(results[0].testName, "Hemoglobin");
  assert.equal(results[0].referenceRange, "13-17"); // names/ranges preserved
  assert.equal(results[1].value, "112");
  assert.equal(results[2].testName, "Cholesterol");
});

test("withReplacedResults appends and removes (e.g. cleared pulse) with correct BP indices", () => {
  const r = report("r1", "2026-09-02", [
    { testName: "Systolic blood pressure", value: "122", unit: "mmHg" },
    { testName: "Diastolic blood pressure", value: "78", unit: "mmHg" },
    { testName: "Pulse rate", value: "72", unit: "bpm" },
  ]);
  // Replace both pair members, drop the pulse.
  const noPulse: CareResultInput[] = withReplacedResults(
    r,
    [
      { index: 0, result: { testName: "Systolic blood pressure", value: "126", unit: "mmHg" } },
      { index: 1, result: { testName: "Diastolic blood pressure", value: "80", unit: "mmHg" } },
    ],
    [2],
  );
  assert.deepEqual(
    noPulse.map((x) => [x.testName, x.value]),
    [["Systolic blood pressure", "126"], ["Diastolic blood pressure", "80"]],
  );
  // Pulse newly entered on a pair-only report appends.
  const pairOnly = report("r2", "2026-09-03", [
    { testName: "Systolic blood pressure", value: "120", unit: "mmHg" },
    { testName: "Diastolic blood pressure", value: "76", unit: "mmHg" },
  ]);
  const withPulse: CareResultInput[] = withReplacedResults(pairOnly, [
    { index: 0, result: { testName: "Systolic blood pressure", value: "120", unit: "mmHg" } },
    { index: 1, result: { testName: "Diastolic blood pressure", value: "76", unit: "mmHg" } },
    { index: 2, result: { testName: "Pulse rate", value: "70", unit: "bpm" } },
  ]);
  assert.equal(withPulse.length, 3);
  assert.equal(withPulse[2].value, "70");
});

test("baseUpdateFields reuses title/date and the stored measurement time", () => {
  const timed = baseUpdateFields(report("r1", "2026-09-01", [], "09:15"));
  assert.equal(timed.title, "");
  assert.equal(timed.reportDate, "2026-09-01");
  assert.equal(timed.measurementTime, "09:15");
  const untimed = baseUpdateFields(report("r2", "2026-09-01", []));
  assert.equal(untimed.measurementTime, undefined);
  // Invalid stored time is not propagated.
  const bad = baseUpdateFields(report("r3", "2026-09-01", [], "9am" as string));
  assert.equal(bad.measurementTime, undefined);
});

// ── i18n additions ───────────────────────────────────────────────

test("new pre-meal / TID / edit strings resolve in all three languages", () => {
  g.window = { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
  try {
    for (const lang of ["en", "te", "kn"] as const) {
      setLanguage(lang);
      for (const key of [
        "care.form.context.preMeal",
        "care.form.tidTitle",
        "care.form.tidBody",
        "care.form.timeLabel",
        "care.edit",
        "care.update",
        "care.cancel",
        "care.chart.legend.systolic",
        "care.chart.legend.diastolic",
        "care.series.pre-meal.mgdl",
      ]) {
        assert.notEqual(careT(key), key, `${lang}: ${key}`);
      }
    }
  } finally {
    setLanguage("en");
    delete g.window;
  }
});
