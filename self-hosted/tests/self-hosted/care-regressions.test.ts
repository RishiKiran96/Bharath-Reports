import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report } from "../../lib/api/client.ts";
import { collectBpEntries, collectHba1cEntries, collectGlucoseEntries, summarizeSeries, windowCutoff } from "../../lib/data/care.ts";

const record = (results: Report["results"], createdAt = "2026-09-07T09:00:00Z"): Report => ({ id: createdAt, personId: "p", title: "Reading", reportDate: "2026-09-07", labName: null, notes: null, createdAt, measurementTime: null, results });
test("care centers never label other or missing units as percent/mmHg", () => {
  assert.equal(collectHba1cEntries([record([{ testName: "HbA1c", value: "48", unit: "mmol/mol" }])]).length, 0);
  assert.equal(collectBpEntries([record([{ testName: "Systolic blood pressure", value: "16", unit: "kPa" }, { testName: "Diastolic blood pressure", value: "10", unit: "kPa" }])]).length, 0);
  assert.equal(collectHba1cEntries([record([{ testName: "HbA1c", value: "6" }])]).length, 0);
});
test("same-day comparisons use capture order even when API records are newest first", () => {
  const readings = collectGlucoseEntries([record([{ testName: "FBS", value: "102", unit: "mg/dL" }], "2026-09-07T10:00:00Z"), record([{ testName: "FBS", value: "100", unit: "mg/dL" }], "2026-09-07T08:00:00Z")]);
  assert.equal(summarizeSeries(readings, (r) => r.value).change, 2);
});
test("date windows are calendar based in India and UTC", () => {
  const before = process.env.TZ;
  try { process.env.TZ = "Asia/Kolkata"; assert.equal(windowCutoff(30, "2026-09-07"), "2026-08-09"); }
  finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});
