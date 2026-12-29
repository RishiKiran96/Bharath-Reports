// Tests for the blood-test catalog helpers (Task A), derived title (Task B)
// and date normalization for search (Task D). Runs under Node's built-in
// test runner with native TypeScript type stripping (Node >= 22.13).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TEST_CATALOG,
  search,
  byId,
  allIds,
  closestCatalog,
  exactCatalogTest,
  isNonStandardTest,
  partitionResults,
  conditionSynonymsFor,
  CONDITION_SYNONYMS,
} from "../../lib/data/tests-catalog.ts";
import { deriveReportTitle, dateVariants } from "../../components/self-hosted/format.ts";

test("catalog preserves canonical medical values (spot-check)", () => {
  const hb = byId("hemoglobin");
  assert.ok(hb);
  assert.equal(hb.name, "Hemoglobin");
  assert.equal(hb.unit, "g/dL");
  assert.equal(hb.referenceRange, "13.5–17.5 (M) / 12.0–15.5 (F)");
  assert.deepEqual(hb.aliases, ["Hb", "Hgb", "Haemoglobin"]);
  assert.equal(byId("fbs")?.referenceRange, "70–100");
  assert.equal(byId("hba1c")?.referenceRange, "4.0–5.6");
  assert.equal(byId("tsh")?.referenceRange, "0.4–4.5");
  assert.equal(byId("vitamin_d")?.referenceRange, "30–100");
});

test("allIds and byId round-trip over every catalog entry", () => {
  const ids = allIds();
  assert.equal(ids.length, TEST_CATALOG.length);
  for (const id of ids) {
    assert.ok(byId(id), `byId(${id}) missing`);
  }
  assert.equal(new Set(ids).size, ids.length, "ids must be unique");
});

test("search is case-insensitive and prefix-ranks exact/prefix matches first", () => {
  // Exact alias hit ("Hb") ranks before partial name matches.
  const hb = search("Hb");
  assert.ok(hb.length > 0);
  assert.equal(hb[0].id, "hemoglobin");

  // Prefix of canonical name ("thyr") surfaces thyroid tests first.
  const thyr = search("thyr");
  assert.ok(thyr.some((t) => t.id === "tsh"));

  // No-query search returns nothing (callers fall back to the full catalog).
  assert.deepEqual(search(""), []);
  assert.deepEqual(search("   "), []);

  // "hba1c" exact canonical name match.
  assert.equal(search("hba1c")[0].id, "hba1c");
});

test("closestCatalog returns the top match for OCR-ish free text", () => {
  assert.equal(closestCatalog("Hgb")?.id, "hemoglobin");
  assert.equal(closestCatalog("Fasting Glucose")?.id, "fbs");
  assert.equal(closestCatalog("T3")?.id, "total_t3");
});

test("exactCatalogTest matches only exact name/alias hits (case/punctuation-insensitive)", () => {
  assert.equal(exactCatalogTest("Hemoglobin")?.id, "hemoglobin");
  assert.equal(exactCatalogTest("  hb ")?.id, "hemoglobin");
  assert.equal(exactCatalogTest("Haemoglobin")?.id, "hemoglobin");
  assert.equal(exactCatalogTest("hemoglob"), undefined, "prefix alone is not in the dropdown");
  assert.equal(exactCatalogTest("Some Made-Up Test"), undefined);
  assert.equal(exactCatalogTest(""), undefined);
});

test("isNonStandardTest flags only typed names with no catalog entry", () => {
  assert.equal(isNonStandardTest("hemoglobin", "Anything"), false, "picked catalog test is standard");
  assert.equal(isNonStandardTest("", "Hemoglobin"), false, "exact catalog name is standard (needs a pick)");
  assert.equal(isNonStandardTest("", "Hb"), false, "exact alias is standard (needs a pick)");
  assert.equal(isNonStandardTest("", ""), false, "blank rows are unconfirmed, not non-standard");
  assert.equal(isNonStandardTest("", "Mystery Panel X"), true);
  assert.equal(isNonStandardTest("not-a-real-id", "Mystery Panel X"), true, "invalid id + unknown name");
});

test("partitionResults splits standard / non-standard / unconfirmed rows", () => {
  const rows = [
    { testId: "hemoglobin", testName: "Hemoglobin" },
    { testId: "", testName: "Hb" },
    { testId: "", testName: "Mystery Panel X" },
    { testId: "", testName: "" },
  ];
  const parts = partitionResults(rows);
  assert.deepEqual(parts.standard.map((r) => r.testName), ["Hemoglobin"]);
  assert.deepEqual(parts.nonStandard.map((r) => r.testName), ["Mystery Panel X"]);
  assert.deepEqual(parts.unconfirmed.map((r) => r.testName), ["Hb", ""]);
});

test("device readings have confirmation choices without invented glucose units or ranges", () => {
  assert.equal(closestCatalog("Pre-meal Blood Sugar")?.id, "premeal_glucose");
  assert.equal(closestCatalog("Blood Glucose")?.id, "glucose_unspecified");
  assert.equal(closestCatalog("Blood pressure")?.id, "bp_combined");
  assert.equal(closestCatalog("SYS")?.id, "bp_systolic");
  assert.equal(closestCatalog("DIA")?.id, "bp_diastolic");
  assert.equal(closestCatalog("PUL")?.id, "pulse_rate");
  assert.equal(byId("glucose_unspecified")?.unit, "");
  assert.equal(byId("glucose_unspecified")?.referenceRange, "");
  assert.equal(byId("premeal_glucose")?.referenceRange, "");
});

test("CONDITION_SYNONYMS expands plain-language conditions", () => {
  assert.deepEqual(conditionSynonymsFor("diabetes"), ["glucose", "fasting blood sugar", "hba1c", "glycated hemoglobin"]);
  assert.ok(conditionSynonymsFor("vitamin d").includes("vitamin d"));
  assert.ok(conditionSynonymsFor("iron deficiency").includes("ferritin"));
  assert.deepEqual(conditionSynonymsFor("no-such-condition"), []);
  // Very short / empty queries don't explode into all synonyms.
  assert.deepEqual(conditionSynonymsFor("a"), []);
  assert.deepEqual(conditionSynonymsFor(""), []);
  assert.equal(typeof CONDITION_SYNONYMS.hypertension, "object");
});

test("deriveReportTitle follows the founder rule", () => {
  assert.equal(deriveReportTitle([{ testName: "Hemoglobin" }]), "Hemoglobin");
  assert.equal(
    deriveReportTitle([{ testName: "Hemoglobin" }, { testName: "TSH" }, { testName: "HbA1c" }]),
    "Hemoglobin + 2 more",
  );
  assert.equal(deriveReportTitle([]), "Report");
  assert.equal(deriveReportTitle([{ testName: "  " }]), "Report");
});

test("dateVariants cover the documented search formats", () => {
  const v = dateVariants("2026-09-06");
  assert.ok(v.includes("2026-09-06"));
  assert.ok(v.includes("06/09/2026"));
  assert.ok(v.includes("sep 6"));
  assert.ok(v.includes("6 sep 2026"));
  // Query "Sep 6" / "6 Sep 2026" therefore match the report row.
  assert.ok(v.some((x) => x.includes("sep 6")));
  assert.ok(v.some((x) => x.includes("6 sep 2026")));
  // Invalid input degrades to a lowercase passthrough, never throws.
  assert.deepEqual(dateVariants("not-a-date"), ["not-a-date"]);
});
