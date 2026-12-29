// F7 pure-logic tests: panel-derived report titles (incl. mixed panels),
// sanity conversion/warning logic, and t() English fallback behaviour; the
// client shapes live in api-client.test.ts. Runs under Node's built-in test
// runner with native TypeScript type stripping (Node >= 22.13).
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import {
  byId,
  deriveReportTitleForTests,
  exactCatalogMatch,
  isSanityWarning,
} from "../../lib/data/tests-catalog.ts";
import { t, englishKeys } from "../../lib/i18n/strings.ts";

// ── exactCatalogMatch: typed exact names resolve on Save (issue #14) ──

test("exactCatalogMatch: exact canonical names and aliases resolve, case-insensitively", () => {
  assert.equal(exactCatalogMatch("Hemoglobin")?.id, "hemoglobin");
  assert.equal(exactCatalogMatch("  hemoglobin ")?.id, "hemoglobin");
  assert.equal(exactCatalogMatch("Hb")?.id, "hemoglobin");
  assert.equal(exactCatalogMatch("hba1c")?.id, "hba1c");
});

test("exactCatalogMatch: punctuation/spacing variants resolve (not just lowercase equality)", () => {
  // "Hb A1c" / "Non-HDL" never equal a catalog string under plain
  // toLowerCase() === comparison, so the old hand-rolled check missed them.
  assert.equal(exactCatalogMatch("Hb A1c")?.id, "hba1c");
  assert.equal(exactCatalogMatch("Non-HDL")?.id, "non_hdl");
  assert.equal(exactCatalogMatch("non hdl")?.id, "non_hdl");
});

test("exactCatalogMatch: partial, unknown and empty text never resolve", () => {
  assert.equal(exactCatalogMatch("hemoglob"), undefined);
  assert.equal(exactCatalogMatch("Hemoglobin A1"), undefined);
  assert.equal(exactCatalogMatch("not a real test"), undefined);
  assert.equal(exactCatalogMatch(""), undefined);
  assert.equal(exactCatalogMatch("   "), undefined);
});

// ── Panel-derived titles ─────────────────────────────────────────

test("panel titles: ≥2 tests sharing a panel use the founder panel name", () => {
  // CBC pair → mapped CBC display name.
  assert.equal(deriveReportTitleForTests(["hemoglobin", "hematocrit"]), "Complete Blood Count (CBC)");
  assert.equal(deriveReportTitleForTests(["hemoglobin", "hematocrit", "wbc"]), "Complete Blood Count (CBC)");
  // Lipid pair → mapped name.
  assert.equal(deriveReportTitleForTests(["ldl", "hdl", "total_cholesterol"]), "Fasting Lipid Profile");
  // kft / lft / thyroid / sugar mappings.
  assert.equal(deriveReportTitleForTests(["urea", "creatinine"]), "Kidney Function Test (KFT)");
  assert.equal(deriveReportTitleForTests(["alt", "ast"]), "Liver Function Test (LFT)");
  assert.equal(deriveReportTitleForTests(["tsh", "ft4"]), "Thyroid Profile");
  assert.equal(deriveReportTitleForTests(["fbs", "hba1c"]), "Blood Sugar Panel");
});

test("panel titles: unmapped panels fall back to the catalog panel text", () => {
  assert.equal(deriveReportTitleForTests(["ferritin", "tibc"]), "Iron Studies");
});

test("panel titles: mixed panels pick the first panel reaching a pair", () => {
  // Two CBC tests come first; lipid only has one test → CBC wins.
  assert.equal(deriveReportTitleForTests(["hemoglobin", "ldl", "hematocrit"]), "Complete Blood Count (CBC)");
  // Two lipid then two CBC → lipid wins (first panel in row order).
  assert.equal(deriveReportTitleForTests(["ldl", "wbc", "hdl"]), "Fasting Lipid Profile");
});

test("panel titles: single test keeps the first-test rule; unshared extras fall back", () => {
  assert.equal(deriveReportTitleForTests(["hemoglobin"]), "Hemoglobin");
  // No panel pair → classic "first + N more" wording.
  assert.equal(deriveReportTitleForTests(["hemoglobin", "tsh", "hba1c"]), "Hemoglobin + 2 more");
  assert.equal(deriveReportTitleForTests([]), "Report");
});

// ── Sanity warnings (advisory) ────────────────────────────────────

test("sanity: numeric values inside the catalog range never warn", () => {
  assert.equal(isSanityWarning("fbs", "90", "mg/dL"), false);
  assert.equal(isSanityWarning("fbs", "100", "mg/dl"), false);
  assert.equal(isSanityWarning("hemoglobin", "14", "g/dL"), false);
  assert.equal(isSanityWarning("hemoglobin", "12", "g/dL"), false); // F lower bound (widest)
  assert.equal(isSanityWarning("creatinine", "1.0", "mg/dL"), false);
  assert.equal(isSanityWarning("total_cholesterol", "180", "mg/dL"), false);
  assert.equal(isSanityWarning("urea", "30", ""), false); // missing unit assumed catalog
});

test("sanity: outside range without conversion warns", () => {
  assert.equal(isSanityWarning("fbs", "900", "mg/dL"), true);
  assert.equal(isSanityWarning("hemoglobin", "2", "g/dL"), true);
  assert.equal(isSanityWarning("tsh", "95", "µIU/mL"), true);
});

test("sanity: plausible unit conversions convert before comparing", () => {
  // Glucose mmol/L ×18 → mg/dL: 5.0 mmol/L = 90 mg/dL → inside.
  assert.equal(isSanityWarning("fbs", "5.0", "mmol/L"), false);
  // 0.02 mmol/L = 0.36 mg/dL → below 70 → warn.
  assert.equal(isSanityWarning("fbs", "0.02", "mmol/l"), true);
  // Hemoglobin g/L → g/dL: 140 g/L = 14 g/dL → fine; 20 g/L = 2 → warn.
  assert.equal(isSanityWarning("hemoglobin", "140", "g/L"), false);
  assert.equal(isSanityWarning("hemoglobin", "20", "g/L"), true);
  // Cholesterol mmol/L ÷38.67: 5.2 mmol/L ≈ 201 mg/dL → just above <200 → warn (advisory).
  assert.equal(isSanityWarning("total_cholesterol", "5.2", "mmol/L"), true);
  assert.equal(isSanityWarning("total_cholesterol", "4.8", "mmol/L"), false);
  // Triglycerides ÷88.57: 1.5 mmol/L ≈ 132.8 mg/dL < 150 → fine.
  assert.equal(isSanityWarning("triglycerides", "1.5", "mmol/L"), false);
  // Creatinine µmol/L ÷88.4: 88 µmol/L ≈ 1.0 mg/dL → fine; 900 µmol/L ≈ 10 → warn.
  assert.equal(isSanityWarning("creatinine", "88", "umol/l"), false); // µ→u relaxed match
  assert.equal(isSanityWarning("creatinine", "900", "µmol/L"), true);
  // Urea ÷2.8 (mmol→mg/dL ×2.8): 7.2 mmol/L ≈ 20 mg/dL → inside → fine; 1.4 ≈ 4 → warn.
  assert.equal(isSanityWarning("urea", "7.2", "mmol/L"), false);
  assert.equal(isSanityWarning("urea", "1.4", "mmol/L"), true);
});

test("sanity: unknown units, non-numeric values and ratio formats never warn", () => {
  assert.equal(isSanityWarning("fbs", "90", "bogus"), false);
  assert.equal(isSanityWarning("fbs", "not-a-number", "mg/dL"), false);
  assert.equal(isSanityWarning("ana", "2", ""), false); // titer ranges are skipped
  assert.equal(isSanityWarning("wbc", "6000", "/µL"), false); // commas in range parse
  assert.equal(isSanityWarning("platelets", "250000", "/µL"), false);
  assert.equal(isSanityWarning("platelets", "250,000", "/µL"), false);
  assert.equal(isSanityWarning("unknown-test", "5", ""), false);
});

// ── t() English fallback ─────────────────────────────────────────

function installLang(value: string | null) {
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: { getItem: (k: string) => (k === "br-lang" ? value : null), setItem: () => {} },
  };
}

function removeWindow() {
  delete (globalThis as unknown as { window?: unknown }).window;
}

beforeEach(removeWindow);
afterEach(removeWindow);

test("t() resolves known keys (English fallback) and interpolates vars", () => {
  assert.equal(t("records.export"), "Export your data");
  assert.equal(t("records.tabs.allReports"), "All reports");
  assert.equal(t("records.reports.sub.many", { count: 3 }), "3 reports, newest first.");
  assert.equal(t("error.sanity", { test: "Hemoglobin" }), "Value looks unusual for Hemoglobin — check units or typos");
  assert.equal(t("records.table.deleteAria", { title: "CBC", id: "1234abcd" }), "Delete report CBC (1234abcd)");
});

test("t() uses Telugu/Kannada and preserves unknown-key fallback", () => {
  installLang("te");
  assert.notEqual(t("login.title"), "Sign in");
  installLang("kn");
  assert.notEqual(t("records.signOut"), "Sign out");
  installLang("en");
  assert.equal(t("totally.missing.key"), "totally.missing.key");
});

test("t() is SSR-safe and englishKeys covers the exported surface", () => {
  assert.equal(t("login.title"), "Sign in");
  assert.ok(englishKeys().includes("records.export"));
  assert.ok(englishKeys().includes("family.limitNote"));
});

// Guard: every catalog test used in the helper maps back via byId (sanity).
test("sanity conversion table only references real catalog ids", () => {
  for (const id of ["hemoglobin", "fbs", "ppbs", "rbs", "total_cholesterol", "ldl", "hdl", "non_hdl", "triglycerides", "creatinine", "urea"]) {
    assert.ok(byId(id), `${id} must exist in the catalog`);
  }
});
