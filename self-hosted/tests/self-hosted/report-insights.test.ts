import assert from "node:assert/strict";
import { test } from "node:test";
import type { Report, ResultInput } from "../../lib/api/client.ts";
import { changeBriefing } from "../../components/self-hosted/report-insights.ts";
import { careReadingsSummary } from "../../lib/data/dashboard.ts";

function report(id: string, reportDate: string, results: ResultInput[]): Report {
  return {
    id,
    personId: "synthetic-person",
    title: id,
    reportDate,
    labName: null,
    notes: null,
    results,
    createdAt: `${reportDate}T09:00:00Z`,
    measurementTime: null,
  };
}

const haemoglobin = (value: string): ResultInput => ({
  testName: "Haemoglobin",
  value,
  unit: "g/dL",
  referenceRange: "12 - 16",
});

test("a newer care-only report does not suppress a laboratory briefing", () => {
  const reports = [
    report("lab-old", "2026-12-01", [haemoglobin("13")]),
    report("lab-new", "2026-12-10", [haemoglobin("14")]),
    report("sugar-newest", "2026-12-20", [
      { testName: "Fasting Blood Sugar", value: "95", unit: "mg/dL" },
    ]),
  ];

  const briefing = changeBriefing(careReadingsSummary(reports).visibleReports);
  assert.equal(briefing?.title, "lab-new");
  assert.deepEqual(briefing?.items.map((item) => item.name), ["Haemoglobin"]);
});

test("mixed reports contribute visible lab results without hidden care readings", () => {
  const reports = [
    report("lab-old", "2026-12-01", [
      haemoglobin("13"),
      { testName: "Fasting Blood Sugar", value: "90", unit: "mg/dL" },
    ]),
    report("lab-mixed-new", "2026-12-10", [
      haemoglobin("14"),
      { testName: "Fasting Blood Sugar", value: "105", unit: "mg/dL" },
    ]),
  ];

  const briefing = changeBriefing(careReadingsSummary(reports).visibleReports);
  assert.deepEqual(briefing?.items.map((item) => item.name), ["Haemoglobin"]);
  assert.equal(briefing?.items[0]?.prevText, "13");
  assert.equal(briefing?.items[0]?.currText, "14");
});

test("care-only records produce no laboratory change briefing", () => {
  const reports = [
    report("sugar-old", "2026-12-01", [
      { testName: "Fasting Blood Sugar", value: "90", unit: "mg/dL" },
    ]),
    report("bp-new", "2026-12-10", [
      { testName: "Systolic blood pressure", value: "120", unit: "mmHg" },
      { testName: "Diastolic blood pressure", value: "80", unit: "mmHg" },
    ]),
  ];

  assert.equal(changeBriefing(careReadingsSummary(reports).visibleReports), null);
});
