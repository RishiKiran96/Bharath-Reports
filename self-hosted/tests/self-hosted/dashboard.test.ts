import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report, ResultInput } from "../../lib/api/client.ts";
import { careOnlySummary, careReadingsSummary, hiddenCareResultCounts } from "../../lib/data/dashboard.ts";

function report(id: string, results: ResultInput[]): Report {
  return {
    id,
    personId: "synthetic-person",
    title: id,
    reportDate: "2026-12-01",
    labName: null,
    notes: null,
    results,
    createdAt: "2026-12-01T09:00:00Z",
    measurementTime: null,
  };
}

const glucose = report("glucose", [
  { testName: "Fasting Blood Sugar", value: "90", unit: "mg/dL" },
]);
const hba1c = report("hba1c", [
  { testName: "HbA1c", value: "5.5", unit: "%" },
]);
const pressure = report("pressure", [
  { testName: "Systolic blood pressure", value: "120", unit: "mmHg" },
  { testName: "Diastolic blood pressure", value: "80", unit: "mmHg" },
  { testName: "Pulse rate", value: "72", unit: "bpm" },
]);

test("a profile without any saved readings has no care shortcuts", () => {
  assert.equal(careOnlySummary([]), null);
});

test("care-only records expose exactly the relevant care areas", () => {
  assert.deepEqual(careOnlySummary([glucose]), { diabetes: true, hypertension: false });
  assert.deepEqual(careOnlySummary([hba1c]), { diabetes: true, hypertension: false });
  assert.deepEqual(careOnlySummary([pressure]), { diabetes: false, hypertension: true });
  assert.deepEqual(careOnlySummary([glucose, hba1c, pressure]), { diabetes: true, hypertension: true });
  const meter = report("meter", [
    { testName: "Blood Glucose", value: "96", unit: "mg/dL" },
  ]);
  assert.deepEqual(careOnlySummary([meter]), { diabetes: true, hypertension: false });
});

test("combined blood pressure with pulse counts as care-only too", () => {
  const combined = report("combined", [
    { testName: "Blood pressure", value: "120/80", unit: "mmHg" },
    { testName: "Heart rate", value: "72", unit: "bpm" },
  ]);
  assert.deepEqual(careOnlySummary([combined]), { diabetes: false, hypertension: true });
});

test("mixed lab reports and incomplete readings are not care-only", () => {
  const lab = report("lab", [
    ...glucose.results,
    { testName: "Haemoglobin", value: "14", unit: "g/dL" },
  ]);
  const incomplete = report("incomplete", [
    { testName: "Systolic blood pressure", value: "120", unit: "mmHg" },
  ]);
  assert.equal(careOnlySummary([glucose, lab]), null);
  assert.equal(careOnlySummary([pressure, incomplete]), null);
});

test("care navigation remains available and hides care results while retaining report metadata", () => {
  const lab = report("lab", [
    ...glucose.results,
    { testName: "Haemoglobin", value: "14", unit: "g/dL" },
  ]);
  const summary = careReadingsSummary([glucose, pressure, lab]);
  assert.equal(summary.diabetes, true);
  assert.equal(summary.hypertension, true);
  assert.deepEqual(summary.visibleReports.map(item => item.id), ["glucose", "pressure", "lab"]);
  assert.deepEqual(summary.visibleReports.map(item => item.results.map(result => result.testName)), [
    [], [], ["Haemoglobin"],
  ]);
  assert.deepEqual(hiddenCareResultCounts(lab), { glucose: 1, bloodPressure: 0 });
  assert.deepEqual(hiddenCareResultCounts(pressure), { glucose: 0, bloodPressure: 3 });
});

test("mixed glucose and blood pressure reports disclose each hidden measurement type", () => {
  const mixed = report("mixed", [
    ...glucose.results,
    ...pressure.results,
    { testName: "Haemoglobin", value: "14", unit: "g/dL" },
  ]);
  assert.deepEqual(hiddenCareResultCounts(mixed), { glucose: 1, bloodPressure: 3 });
  assert.deepEqual(careReadingsSummary([mixed]).visibleReports[0]?.results.map(result => result.testName), ["Haemoglobin"]);
});
