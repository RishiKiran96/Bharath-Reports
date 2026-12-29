// Behavioral tests for the shared report-save decision/payload helpers
// (components/self-hosted/report-save.ts) — the exact logic AddReportForm,
// OcrCard and the records page delegate to. Covers the add-anyway / skip
// flows, unconfirmed-row blocking, device-draft validation, and the
// submission-boundary payload derivation (title, canonical names, "-"
// reference range). Runs under Node's built-in test runner.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  planNonStandardSave,
  previewReportTitle,
  resolveNonStandardSave,
  resolveReportSave,
  type SaveableRow,
} from "../../components/self-hosted/report-save.ts";

const standard = (over: Partial<SaveableRow> = {}): SaveableRow => ({
  testId: "hemoglobin",
  testName: "Hemoglobin",
  value: "13.5",
  unit: "g/dL",
  referenceRange: "13.5–17.5 (M) / 12.0–15.5 (F)",
  ...over,
});

const nonStandard = (over: Partial<SaveableRow> = {}): SaveableRow => ({
  testId: "",
  testName: "Mystery Panel X",
  value: "7",
  ...over,
});

// ---------------------------------------------------------------------------
// planNonStandardSave — partition first, then validate standard rows only
// ---------------------------------------------------------------------------

test("plan: complete standard + non-standard with EMPTY value opens the dialog (does not block)", () => {
  const rows = [standard(), nonStandard({ value: "" })];
  const plan = planNonStandardSave(rows);
  assert.equal(plan.kind, "dialog");
  if (plan.kind !== "dialog") return;
  assert.deepEqual(plan.standard.map((r) => r.testName), ["Hemoglobin"]);
  assert.deepEqual(plan.nonStandard.map((r) => r.testName), ["Mystery Panel X"]);
});

test("plan: standard row with empty value is an emptyValue error (no dialog)", () => {
  const plan = planNonStandardSave([standard({ value: " " }), nonStandard()]);
  assert.deepEqual(plan, { kind: "error", reason: "emptyValue" });
});

test("plan: all-standard complete rows submit directly", () => {
  const rows = [standard(), standard({ testId: "hematocrit", testName: "Hematocrit", value: "40" })];
  assert.deepEqual(planNonStandardSave(rows), { kind: "submit", rows });
});

test("plan: unconfirmed catalog names (exact name or alias, never picked) are blocked", () => {
  for (const testName of ["Hemoglobin", "Hb", "  hemoglobin  "]) {
    const plan = planNonStandardSave([standard(), { testId: "", testName, value: "1" }]);
    assert.deepEqual(plan, { kind: "error", reason: "pickTests" }, testName);
  }
});

test("plan: blank test names and empty row lists are blocked", () => {
  assert.deepEqual(planNonStandardSave([standard({ testName: "  " })]), {
    kind: "error",
    reason: "pickTests",
  });
  assert.deepEqual(planNonStandardSave([]), { kind: "error", reason: "pickTests" });
});

test("plan: device drafts require a unit on STANDARD rows before the dialog", () => {
  const plan = planNonStandardSave([standard({ unit: "" }), nonStandard()], { requireUnit: true });
  assert.deepEqual(plan, { kind: "error", reason: "deviceUnit" });
});

test("plan: device drafts do NOT require a unit on non-standard rows yet", () => {
  const plan = planNonStandardSave([standard(), nonStandard({ unit: "" })], { requireUnit: true });
  assert.equal(plan.kind, "dialog");
});

// ---------------------------------------------------------------------------
// resolveNonStandardSave — the dialog decisions
// ---------------------------------------------------------------------------

test("resolve skip: submits ONLY the standard rows even when the non-standard value is empty", () => {
  const rows = [standard(), nonStandard({ value: "" })];
  const resolution = resolveNonStandardSave(rows, false);
  assert.equal(resolution.kind, "submit");
  if (resolution.kind !== "submit") return;
  assert.deepEqual(resolution.rows.map((r) => r.testName), ["Hemoglobin"]);
});

test("resolve skip: with no standard rows left there is nothing to save", () => {
  const resolution = resolveNonStandardSave([nonStandard()], false);
  assert.deepEqual(resolution, { kind: "error", reason: "pickTests" });
});

test("resolve add-anyway: empty non-standard value is an emptyValue error, nothing submits", () => {
  const rows = [standard(), nonStandard({ value: "" })];
  const resolution = resolveNonStandardSave(rows, true);
  assert.deepEqual(resolution, { kind: "error", reason: "emptyValue" });
});

test("resolve add-anyway: complete rows submit exactly as written, in order", () => {
  const rows = [nonStandard({ value: "7", unit: "u/L" }), standard()];
  const resolution = resolveNonStandardSave(rows, true);
  assert.deepEqual(resolution, { kind: "submit", rows });
});

test("resolve add-anyway: device drafts validate the non-standard unit too", () => {
  const rows = [standard(), nonStandard({ unit: "  " })];
  assert.deepEqual(resolveNonStandardSave(rows, true, { requireUnit: true }), {
    kind: "error",
    reason: "deviceUnit",
  });
  // …but skipping the same rows still saves the standard device reading.
  const skipped = resolveNonStandardSave(rows, false, { requireUnit: true });
  assert.equal(skipped.kind, "submit");
});

test("resolve add-anyway: unconfirmed catalog names can never sneak in", () => {
  const rows = [standard(), { testId: "", testName: "Hb", value: "1" }];
  assert.deepEqual(resolveNonStandardSave(rows, true), { kind: "error", reason: "pickTests" });
});

// ---------------------------------------------------------------------------
// Edit mode — unchanged stored rows pass through, new/changed rows ask
// ---------------------------------------------------------------------------

type StoredRow = SaveableRow & { storedUnchanged?: boolean };
const storedNonStandard = (over: Partial<StoredRow> = {}): StoredRow => ({
  ...nonStandard({ testName: "Stored Panel X" }),
  storedUnchanged: true,
  ...over,
});
const editOpts = { unchangedStored: (r: StoredRow) => r.storedUnchanged === true };

test("plan (edit): unchanged stored non-standard row submits directly, no dialog", () => {
  const rows: StoredRow[] = [standard(), storedNonStandard()];
  assert.deepEqual(planNonStandardSave(rows, editOpts), { kind: "submit", rows });
});

test("plan (edit): a newly added non-standard row cannot bypass the dialog", () => {
  const rows: StoredRow[] = [standard(), storedNonStandard(), nonStandard({ testName: "Brand New Panel" })];
  const plan = planNonStandardSave(rows, editOpts);
  assert.equal(plan.kind, "dialog");
  if (plan.kind !== "dialog") return;
  // Only the new row awaits a decision; the unchanged stored row is kept
  // either way and is never listed as pending.
  assert.deepEqual(plan.nonStandard.map((r) => r.testName), ["Brand New Panel"]);
  assert.deepEqual(plan.standard.map((r) => r.testName), ["Hemoglobin", "Stored Panel X"]);
});

test("resolve skip (edit): drops only the new row, keeps the unchanged stored row", () => {
  const rows: StoredRow[] = [
    standard(),
    storedNonStandard(),
    nonStandard({ testName: "Brand New Panel", value: "" }),
  ];
  const resolution = resolveNonStandardSave(rows, false, editOpts);
  assert.equal(resolution.kind, "submit");
  if (resolution.kind !== "submit") return;
  assert.deepEqual(resolution.rows.map((r) => r.testName), ["Hemoglobin", "Stored Panel X"]);
});

test("resolve add-anyway (edit): submits every row exactly as written, in order", () => {
  const rows: StoredRow[] = [
    storedNonStandard(),
    standard(),
    nonStandard({ testName: "Brand New Panel", value: "9" }),
  ];
  assert.deepEqual(resolveNonStandardSave(rows, true, editOpts), { kind: "submit", rows });
});

test("resolve skip (edit): nothing standard left but a stored row remains saveable", () => {
  const rows: StoredRow[] = [storedNonStandard(), nonStandard({ testName: "Brand New Panel" })];
  const resolution = resolveNonStandardSave(rows, false, editOpts);
  assert.equal(resolution.kind, "submit");
  if (resolution.kind !== "submit") return;
  assert.deepEqual(resolution.rows.map((r) => r.testName), ["Stored Panel X"]);
});

// ---------------------------------------------------------------------------
// resolveReportSave — records-page submission boundary + payload derivation
// ---------------------------------------------------------------------------

test("boundary (add path): unconfirmed Hemoglobin / Hb rows are REJECTED", () => {
  for (const testName of ["Hemoglobin", "Hb"]) {
    assert.deepEqual(resolveReportSave([{ testId: "", testName, value: "5" }]), { ok: false }, testName);
  }
});

test("boundary (add path): genuinely non-standard rows are ACCEPTED with range '-'", () => {
  const resolved = resolveReportSave([nonStandard()]);
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.title, "Mystery Panel X");
  assert.deepEqual(resolved.results, [
    { testName: "Mystery Panel X", value: "7", referenceRange: "-" },
  ]);
});

test("boundary (OCR path): mixed rows apply the same accept/reject rule", () => {
  const accepted = resolveReportSave([standard(), nonStandard()]);
  assert.equal(accepted.ok, true);
  const rejected = resolveReportSave([standard(), { testId: "", testName: "Hemoglobin", value: "1" }]);
  assert.deepEqual(rejected, { ok: false });
});

test("boundary: unknown testIds, blank names and empty lists are rejected", () => {
  assert.deepEqual(resolveReportSave([{ testId: "nope", testName: "Mystery Panel X", value: "1" }]), { ok: false });
  assert.deepEqual(resolveReportSave([{ testId: "", testName: " ", value: "1" }]), { ok: false });
  assert.deepEqual(resolveReportSave([]), { ok: false });
});

test("payload: mixed report is titled from the written names; '-' only where no range was given", () => {
  const resolved = resolveReportSave([
    standard({ referenceRange: "" }),
    nonStandard({ unit: "u/L" }),
    nonStandard({ testName: "Custom Panel Y", value: "2", referenceRange: "1–3" }),
  ]);
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.title, "Hemoglobin + 2 more");
  // Standard row: no invented range (canonical rows omit it), no "-" fallback.
  assert.deepEqual(resolved.results[0], { testName: "Hemoglobin", value: "13.5", unit: "g/dL" });
  // Non-standard without a range gets "-"; with a range keeps it verbatim.
  assert.deepEqual(resolved.results[1], {
    testName: "Mystery Panel X",
    value: "7",
    unit: "u/L",
    referenceRange: "-",
  });
  assert.deepEqual(resolved.results[2], {
    testName: "Custom Panel Y",
    value: "2",
    referenceRange: "1–3",
  });
});

test("payload: all-standard report keeps the panel-aware title and canonical names", () => {
  const resolved = resolveReportSave([
    // Alias spelling in testName is canonicalized from the picked testId.
    standard({ testName: "Hb" }),
    standard({ testId: "hematocrit", testName: "Hematocrit", value: "40" }),
  ]);
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.title, "Complete Blood Count (CBC)");
  assert.deepEqual(resolved.results.map((r) => r.testName), ["Hemoglobin", "Hematocrit"]);
});

test("boundary: a >120-char testName (or overlong value/unit/range) is REJECTED before the API", () => {
  const long = "X".repeat(121);
  assert.equal(resolveReportSave([nonStandard({ testName: long })]).ok, false);
  assert.equal(resolveReportSave([standard({ value: long })]).ok, false);
  assert.equal(resolveReportSave([nonStandard({ unit: "u".repeat(41) })]).ok, false);
  assert.equal(resolveReportSave([nonStandard({ referenceRange: long })]).ok, false);
  // Exactly at the cap is fine.
  assert.equal(resolveReportSave([nonStandard({ testName: "X".repeat(120) })]).ok, true);
});

test("plan/resolve: an overlong non-standard row still opens the dialog; Add anyway is tooLong, Skip saves the standard row", () => {
  const rows = [standard(), nonStandard({ testName: "X".repeat(121) })];
  assert.equal(planNonStandardSave(rows).kind, "dialog");
  const added = resolveNonStandardSave(rows, true);
  assert.equal(added.kind, "error");
  if (added.kind === "error") assert.equal(added.reason, "tooLong");
  const skipped = resolveNonStandardSave(rows, false);
  assert.equal(skipped.kind, "submit");
  if (skipped.kind === "submit") assert.deepEqual(skipped.rows, [rows[0]]);
});

test("preview: previewReportTitle matches the saved title for mixed and non-standard-only reports", () => {
  const mixed = [standard(), nonStandard()];
  assert.equal(previewReportTitle(mixed), "Hemoglobin + 1 more");
  const resolvedMixed = resolveReportSave(mixed);
  assert.equal(resolvedMixed.ok && resolvedMixed.title, "Hemoglobin + 1 more");
  assert.equal(previewReportTitle([nonStandard()]), "Mystery Panel X");
  const resolvedOnly = resolveReportSave([nonStandard()]);
  assert.equal(resolvedOnly.ok && resolvedOnly.title, "Mystery Panel X");
  // Unconfirmed / blank rows are not savable yet: no preview.
  assert.equal(previewReportTitle([{ testId: "", testName: "Hemoglobin", value: "1" }]), "");
  assert.equal(previewReportTitle([standard({ testName: "" })]), "");
  // Derived titles are capped at 120 chars, preview identical to saved.
  const capped = previewReportTitle([nonStandard({ testName: "X".repeat(120) }), nonStandard()]);
  assert.equal(capped.length, 120);
});

test("payload (edit): non-standard row without a range keeps the range ABSENT (no '-' injected)", () => {
  for (const referenceRange of [undefined, ""] as const) {
    const resolved = resolveReportSave([nonStandard({ referenceRange })], { editing: true });
    assert.equal(resolved.ok, true);
    if (!resolved.ok) return;
    assert.equal("referenceRange" in resolved.results[0], false, String(referenceRange));
    assert.deepEqual(resolved.results, [{ testName: "Mystery Panel X", value: "7" }]);
  }
  // The add path still synthesizes "-" for the same row.
  const added = resolveReportSave([nonStandard({ referenceRange: undefined })]);
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.results[0].referenceRange, "-");
});

test("payload (edit): unchangedStored info — stored rows keep absent range, new/changed rows get '-'", () => {
  const rows: StoredRow[] = [
    storedNonStandard(), // storedUnchanged: true, no referenceRange
    { ...nonStandard({ testName: "Brand New Panel", value: "9" }), storedUnchanged: false },
  ];
  const byFlag = resolveReportSave(rows, { editing: true });
  assert.equal(byFlag.ok, true);
  if (!byFlag.ok) return;
  assert.equal("referenceRange" in byFlag.results[0], false);
  assert.equal(byFlag.results[1].referenceRange, "-");

  const byPredicate = resolveReportSave(rows, {
    editing: true,
    unchangedStored: (r: StoredRow) => r.storedUnchanged === true,
  });
  assert.equal(byPredicate.ok, true);
  if (!byPredicate.ok) return;
  assert.deepEqual(byPredicate.results, [
    { testName: "Stored Panel X", value: "7" },
    { testName: "Brand New Panel", value: "9", referenceRange: "-" },
  ]);
});

test("boundary: explicitly confirmed add-anyway rows are accepted as written; explicit opt-out and unconfirmed rows are rejected", () => {
  const rows = [standard(), nonStandard({ referenceRange: undefined })];
  const confirmed = resolveReportSave(rows, { allowNonStandard: true });
  assert.equal(confirmed.ok, true);
  if (confirmed.ok) {
    assert.deepEqual(confirmed.results.map((r) => r.testName), ["Hemoglobin", "Mystery Panel X"]);
    // Range omitted on the confirmed row becomes "-" (no range as written).
    assert.equal(confirmed.results[1].referenceRange, "-");
  }
  // An explicitly confirmed row may also carry "-" itself, kept verbatim.
  const dashed = resolveReportSave([nonStandard({ referenceRange: "-" })], { allowNonStandard: true });
  assert.equal(dashed.ok, true);
  if (dashed.ok) assert.equal(dashed.results[0].referenceRange, "-");
  // Explicitly not confirmed: rejected.
  assert.equal(resolveReportSave(rows, { allowNonStandard: false }).ok, false);
  // Unconfirmed catalog names are rejected even when add-anyway is confirmed.
  assert.equal(
    resolveReportSave([{ testId: "", testName: "Hb", value: "1" }], { allowNonStandard: true }).ok,
    false,
  );
});

test("resolve: object-form decision (addAnyway / decision) matches the boolean form", () => {
  const rows = [standard(), nonStandard()];
  assert.deepEqual(resolveNonStandardSave(rows, { includeNonStandard: true }), { kind: "submit", rows });
  assert.deepEqual(resolveNonStandardSave(rows, { decision: "addAnyway" }), { kind: "submit", rows });
  const skipped = resolveNonStandardSave(rows, { decision: "skip" });
  assert.equal(skipped.kind, "submit");
  if (skipped.kind === "submit") assert.deepEqual(skipped.rows, [rows[0]]);
});

test("payload: editing keeps written names and an explicit title wins", () => {
  const resolved = resolveReportSave(
    [standard({ testName: "Hb", referenceRange: "-" })],
    { editing: true, title: "My CBC" },
  );
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.title, "My CBC");
  assert.equal(resolved.results[0].testName, "Hb");
  assert.equal(resolved.results[0].referenceRange, "-");
});
