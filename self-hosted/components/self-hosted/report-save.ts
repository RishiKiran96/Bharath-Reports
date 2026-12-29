// Pure save-decision + payload helpers shared by AddReportForm, OcrCard and
// the records page. Kept free of React/DOM so the exact rules the components
// use can be exercised by the Node test runner (see
// tests/self-hosted/report-save.test.ts).
//
// Rules enforced here (single source of truth):
// - Rows are partitioned FIRST (standard / non-standard / unconfirmed).
//   Only approved (standard catalog) rows are ever saved automatically.
//   Non-standard rows (typed/OCR names with no catalog entry) never block
//   saving the standard rows and are NEVER persisted as free text: saving
//   pauses with a notice naming them, telling the user they will not be
//   added and can be added manually later, and confirming saves only the
//   approved rows (however incomplete the non-standard rows are).
//   Exception (edit mode, via `unchangedStored`): a non-standard row that
//   is already stored exactly as written is not newly added by this save,
//   so it is kept as already stored — only newly added/changed
//   non-standard rows pause for the notice and are left out.
// - Blank names and unconfirmed rows (name exactly matches a catalog entry
//   but was never deliberately picked) are rejected.
// - At the records-page submission boundary the same partitioning applies:
//   unconfirmed rows and any non-standard row that is not an unchanged
//   stored row in edit mode are rejected, so no caller can persist an
//   unapproved free-text test (no invented "-" reference range either).

import {
  byId,
  deriveReportTitleForTests,
  partitionResults,
} from "../../lib/data/tests-catalog.ts";
import { deriveReportTitle } from "./format.ts";

export type SaveableRow = {
  testId: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  /**
   * Optional caller-supplied marker (edit flows): true when this row was
   * already stored exactly as written. `resolveReportSave` uses it (when
   * no `unchangedStored` predicate is given) to tell an untouched stored
   * row from a newly added/changed one.
   */
  storedUnchanged?: boolean;
};

export type SavePlanError = "pickTests" | "emptyValue" | "deviceUnit" | "tooLong";

/** Field length caps — mirror the API result schema (testName/value/range
 *  120, unit 40, title 120) so overlong rows fail here with a clear message
 *  instead of a generic API save error. */
export const MAX_TEST_NAME_LENGTH = 120;
export const MAX_VALUE_LENGTH = 120;
export const MAX_UNIT_LENGTH = 40;
export const MAX_REFERENCE_RANGE_LENGTH = 120;
export const MAX_REPORT_TITLE_LENGTH = 120;

function rowTooLong(r: SaveableRow): boolean {
  return (
    r.testName.trim().length > MAX_TEST_NAME_LENGTH ||
    r.value.trim().length > MAX_VALUE_LENGTH ||
    (r.unit?.trim().length ?? 0) > MAX_UNIT_LENGTH ||
    (r.referenceRange?.trim().length ?? 0) > MAX_REFERENCE_RANGE_LENGTH
  );
}

export type SavePlan<T extends SaveableRow> =
  | { kind: "error"; reason: SavePlanError }
  | { kind: "dialog"; standard: T[]; nonStandard: T[] }
  | { kind: "submit"; rows: T[] };

/** Result of confirming the approved-only notice: submit or error, never dialog. */
export type NonStandardResolution<T extends SaveableRow> =
  | { kind: "error"; reason: SavePlanError }
  | { kind: "submit"; rows: T[] };

export type SaveOptions<T extends SaveableRow = SaveableRow> = {
  /** Device (glucometer/BP monitor) drafts require a unit on every row. */
  requireUnit?: boolean;
  /**
   * Edit mode only: true for a non-standard row that is already stored
   * exactly as written (left untouched since the report was loaded). Such
   * rows are already in the stored report, so they are kept silently —
   * they neither open the notice nor are dropped when saving the approved
   * rows. Every other non-standard row (newly added, or changed since
   * loading) is not approved and is left out of the save.
   */
  unchangedStored?: (row: T) => boolean;
};

/**
 * Decide what pressing Save does, partitioning rows BEFORE any value
 * validation so an incomplete non-standard row cannot block the standard
 * results:
 * - error/pickTests: no rows, a blank test name, or an unconfirmed row
 *   (typed name matching a catalog entry but never picked).
 * - error/emptyValue: a row that would be saved without asking (a standard
 *   row, or an unchanged stored non-standard row in edit mode) has no value.
 * - error/deviceUnit: requireUnit and such a row has no unit.
 * - dialog: non-standard rows needing the approved-only notice are present
 *   (in edit mode, newly added/changed ones only). The plan's `standard`
 *   lists every row confirming the notice would save (standard rows plus
 *   unchanged stored non-standard rows), and `nonStandard` only the rows
 *   that will NOT be added.
 * - submit: every row is standard (or unchanged stored) and complete.
 */
export function planNonStandardSave<T extends SaveableRow>(
  rows: T[],
  opts: SaveOptions<T> = {},
): SavePlan<T> {
  if (rows.length === 0 || rows.some((r) => !r.testName.trim())) {
    return { kind: "error", reason: "pickTests" };
  }
  const { standard, nonStandard, unconfirmed } = partitionResults(rows);
  if (unconfirmed.length > 0) return { kind: "error", reason: "pickTests" };
  const pendingNonStandard = nonStandard.filter((r) => !opts.unchangedStored?.(r));
  const kept = rows.filter(
    (r) => standard.includes(r) || (opts.unchangedStored?.(r) && nonStandard.includes(r)),
  );
  if (kept.some((r) => !r.value.trim())) {
    return { kind: "error", reason: "emptyValue" };
  }
  if (opts.requireUnit && kept.some((r) => !r.unit?.trim())) {
    return { kind: "error", reason: "deviceUnit" };
  }
  if (kept.some(rowTooLong)) {
    return { kind: "error", reason: "tooLong" };
  }
  if (pendingNonStandard.length > 0) {
    return { kind: "dialog", standard: kept, nonStandard: pendingNonStandard };
  }
  return { kind: "submit", rows };
}

/**
 * Apply confirmation of the approved-only notice: submits ONLY the
 * approved rows — standard rows plus, in edit mode, unchanged stored
 * non-standard rows (already-stored rows are never silently dropped) —
 * however incomplete the rows being left out are. There is deliberately
 * no "add anyway" path: an unapproved free-text test is never persisted
 * here. Validates the rows about to be saved (blank/unconfirmed names,
 * missing values, device units, overlong fields); error/pickTests when
 * nothing approved remains.
 */
export function resolveNonStandardSave<T extends SaveableRow>(
  rows: T[],
  opts: SaveOptions<T> = {},
): NonStandardResolution<T> {
  const { standard, nonStandard, unconfirmed } = partitionResults(rows);
  if (rows.length === 0 || unconfirmed.length > 0) {
    return { kind: "error", reason: "pickTests" };
  }
  const kept = rows.filter(
    (r) => standard.includes(r) || (opts.unchangedStored?.(r) && nonStandard.includes(r)),
  );
  if (kept.length === 0 || kept.some((r) => !r.testName.trim())) {
    return { kind: "error", reason: "pickTests" };
  }
  if (kept.some((r) => !r.value.trim())) {
    return { kind: "error", reason: "emptyValue" };
  }
  if (opts.requireUnit && kept.some((r) => !r.unit?.trim())) {
    return { kind: "error", reason: "deviceUnit" };
  }
  if (kept.some(rowTooLong)) {
    return { kind: "error", reason: "tooLong" };
  }
  return { kind: "submit", rows: kept };
}

export type ReportSaveResult = {
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
};

export type ResolvedReportSave =
  | { ok: true; title: string; results: ReportSaveResult[] }
  | { ok: false };

/**
 * Records-page submission boundary: validate rows and derive the API payload
 * (title + per-result name/range) in one place for both the typed-report and
 * OCR-draft save paths.
 *
 * Rejects: no results, blank names, unknown non-empty testIds, overlong
 * fields (testName/value/referenceRange over 120 chars, unit over 40),
 * unconfirmed rows (empty testId whose name exactly matches a catalog entry
 * — those must be deliberately picked), and every non-standard row (empty
 * testId, name with no catalog entry) that a caller tried to persist as
 * free text. The one exception is edit mode with an unchanged stored row
 * (the row is already saved exactly as written): it is kept, and its
 * absent range stays absent — editing never silently rewrites a stored
 * field, and no "-" range is ever invented here.
 *
 * Title: an explicit title wins; otherwise panel-aware titles apply when
 * every row is a valid catalog pick, and name-derived titles otherwise
 * (editing keeps this too). Result names are canonicalized from the catalog
 * except in edit mode, where the written names are preserved.
 */
export function resolveReportSave<T extends SaveableRow>(
  results: T[],
  opts: {
    editing?: boolean;
    title?: string;
    unchangedStored?: (row: T) => boolean;
  } = {},
): ResolvedReportSave {
  const editing = !!opts.editing;
  const parts = partitionResults(results);
  const isUnchangedStored = (r: T): boolean =>
    editing &&
    (opts.unchangedStored ? opts.unchangedStored(r) : r.storedUnchanged === true);
  if (
    results.length === 0 ||
    results.some((r) => !r.testName.trim()) ||
    results.some((r) => r.testId !== "" && !byId(r.testId)) ||
    results.some(rowTooLong) ||
    parts.unconfirmed.length > 0 ||
    parts.nonStandard.some((r) => !isUnchangedStored(r))
  ) {
    return { ok: false };
  }
  const allStandard = results.every((r) => byId(r.testId));
  const mappedNames = results.map((r) => ({
    testName: editing ? r.testName : (byId(r.testId)?.name ?? r.testName),
  }));
  const rawTitle =
    opts.title?.trim() ||
    (editing || !allStandard
      ? deriveReportTitle(mappedNames)
      : deriveReportTitleForTests(results.map((r) => r.testId)));
  const title = rawTitle.slice(0, MAX_REPORT_TITLE_LENGTH);
  return {
    ok: true,
    title,
    results: results.map((r) => {
      const canonical = byId(r.testId);
      return {
        testName: editing ? r.testName : (canonical?.name ?? r.testName),
        value: r.value,
        ...(r.unit?.trim() ? { unit: r.unit.trim() } : {}),
        ...(r.referenceRange?.trim()
          ? { referenceRange: r.referenceRange.trim() }
          : {}),
      };
    }),
  };
}

/**
 * Title preview for the add-report form: the title of the APPROVED rows
 * only (standard picks, plus any unchanged stored rows) — exactly the
 * title `resolveReportSave` would save once the unapproved rows are left
 * out (panel-aware for all-standard reports, name-derived otherwise,
 * capped at 120 chars). Returns "" when no approved row is savable yet
 * (only unapproved/blank/unconfirmed/unknown/overlong rows), so the form
 * shows no preview then.
 */
export function previewReportTitle<T extends SaveableRow>(results: T[]): string {
  const kept = results.filter((r) => byId(r.testId) || r.storedUnchanged === true);
  if (kept.length === 0) return "";
  const hasStoredNonStandard = kept.some((r) => !byId(r.testId));
  const resolved = resolveReportSave(kept, hasStoredNonStandard ? { editing: true } : {});
  return resolved.ok ? resolved.title : "";
}
