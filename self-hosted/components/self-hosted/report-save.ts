// Pure save-decision + payload helpers shared by AddReportForm, OcrCard and
// the records page. Kept free of React/DOM so the exact rules the components
// use can be exercised by the Node test runner (see
// tests/self-hosted/report-save.test.ts).
//
// Rules enforced here (single source of truth):
// - Rows are partitioned FIRST (standard / non-standard / unconfirmed).
//   Non-standard rows (typed/OCR names with no catalog entry) never block
//   saving the standard rows: saving pauses for an add-anyway-or-skip
//   decision. Only when the user chooses "add anyway" are the non-standard
//   rows validated (value, and unit for device drafts); choosing "skip"
//   submits the standard rows even if the non-standard rows are incomplete.
//   Exception (edit mode, via `unchangedStored`): a non-standard row that
//   is already stored exactly as written needs no decision and is kept on
//   "skip" too — only newly added/changed non-standard rows pause for one.
// - Blank names and unconfirmed rows (name exactly matches a catalog entry
//   but was never deliberately picked) are rejected.
// - At the records-page submission boundary the same partitioning applies:
//   unconfirmed rows are rejected, while explicitly non-standard rows are
//   accepted as written with reference range "-" when none was given —
//   except in edit mode, where an absent range on an unchanged stored
//   row stays absent (never rewritten to "-"); the "-" fallback there
//   applies only to newly added/changed non-standard rows.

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
  /** True when the user explicitly confirmed adding this non-standard row anyway. */
  confirmedNonStandard?: boolean;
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

/** Result of applying an add-anyway/skip decision: submit or error, never dialog. */
export type NonStandardResolution<T extends SaveableRow> =
  | { kind: "error"; reason: SavePlanError }
  | { kind: "submit"; rows: T[] };

export type SaveOptions<T extends SaveableRow = SaveableRow> = {
  /** Device (glucometer/BP monitor) drafts require a unit on every row. */
  requireUnit?: boolean;
  /** Add-anyway decision when passed as the options object instead of a boolean. */
  includeNonStandard?: boolean;
  addAnyway?: boolean;
  decision?: "addAnyway" | "skip";
  /**
   * Edit mode only: true for a non-standard row that is already stored
   * exactly as written (left untouched since the report was loaded). Such
   * rows are kept silently — they neither open the dialog nor are dropped
   * by "Skip". Every other non-standard row (newly added, or changed since
   * loading) still needs the add-anyway/skip decision.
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
 * - dialog: non-standard rows needing a decision are present (in edit mode,
 *   newly added/changed ones only) — the user decides add-anyway/skip. The
 *   plan's `standard` lists every row "Skip" would keep (standard rows plus
 *   unchanged stored non-standard rows), and `nonStandard` only the rows
 *   awaiting that decision.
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
 * Apply the user's add-anyway-or-skip decision from the alert dialog.
 * - Skip: submits ONLY the standard rows (plus, in edit mode, unchanged
 *   stored non-standard rows — existing rows are never silently dropped),
 *   however incomplete the pending non-standard rows are
 *   (error/pickTests when nothing standard remains).
 * - Add anyway: validates every row about to be saved — blank/unconfirmed
 *   names, missing values, and (for device drafts) missing units — and only
 *   then submits all rows exactly as written.
 */
export function resolveNonStandardSave<T extends SaveableRow>(
  rows: T[],
  includeNonStandardOrOpts: boolean | SaveOptions<T> = false,
  maybeOpts: SaveOptions<T> = {},
): NonStandardResolution<T> {
  const opts: SaveOptions<T> =
    typeof includeNonStandardOrOpts === "boolean" ? maybeOpts : includeNonStandardOrOpts;
  const includeNonStandard =
    typeof includeNonStandardOrOpts === "boolean"
      ? includeNonStandardOrOpts
      : (opts.includeNonStandard ??
        opts.addAnyway ??
        (opts.decision ? opts.decision === "addAnyway" : false));
  const { standard, nonStandard, unconfirmed } = partitionResults(rows);
  if (!includeNonStandard) {
    const kept = rows.filter(
      (r) => standard.includes(r) || (opts.unchangedStored?.(r) && nonStandard.includes(r)),
    );
    if (kept.length === 0 || kept.some((r) => !r.testName.trim())) {
      return { kind: "error", reason: "pickTests" };
    }
    if (kept.some(rowTooLong)) {
      return { kind: "error", reason: "tooLong" };
    }
    return { kind: "submit", rows: kept };
  }
  if (
    rows.length === 0 ||
    rows.some((r) => !r.testName.trim()) ||
    unconfirmed.length > 0
  ) {
    return { kind: "error", reason: "pickTests" };
  }
  if (rows.some((r) => !r.value.trim())) {
    return { kind: "error", reason: "emptyValue" };
  }
  if (opts.requireUnit && rows.some((r) => !r.unit?.trim())) {
    return { kind: "error", reason: "deviceUnit" };
  }
  if (rows.some(rowTooLong)) {
    return { kind: "error", reason: "tooLong" };
  }
  return { kind: "submit", rows };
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
 * fields (testName/value/referenceRange over 120 chars, unit over 40), and
 * unconfirmed rows (empty testId whose name exactly matches a catalog entry
 * — those must be deliberately picked, never silently persisted as
 * non-standard tests). Explicitly non-standard rows (empty testId, name with
 * no catalog entry) are accepted as written.
 *
 * Title: an explicit title wins; otherwise panel-aware titles apply when
 * every row is a valid catalog pick, and name-derived titles otherwise
 * (editing keeps this too). Result names are canonicalized from the catalog
 * except in edit mode, where the written names are preserved. Non-standard
 * rows without a reference range get "-" — except in edit mode: there an
 * absent range is preserved as absent for unchanged stored rows (and,
 * when the caller supplies no unchanged/changed information at all, for
 * every row — editing must never silently rewrite a stored field).
 * Callers that know which rows are new/changed in edit mode pass
 * `unchangedStored` (or mark rows `storedUnchanged`); only rows that are
 * NOT unchanged stored rows then get the "-" fallback.
 */
export function resolveReportSave<T extends SaveableRow>(
  results: T[],
  opts: {
    editing?: boolean;
    title?: string;
    unchangedStored?: (row: T) => boolean;
    /**
     * Explicit add-anyway confirmation for non-standard rows. The forms
     * pass this only after the user chose "Add anyway" in the dialog
     * (direct submits contain no non-standard rows). Absent means the
     * caller already applied that dialog decision (the historical
     * contract); an explicit `false` rejects any non-standard row that
     * is not an unchanged stored row. Unconfirmed catalog-name rows are
     * always rejected regardless.
     */
    allowNonStandard?: boolean;
    includeNonStandard?: boolean;
    addAnyway?: boolean;
    confirmedNonStandard?: boolean;
    nonStandardConfirmed?: boolean;
  } = {},
): ResolvedReportSave {
  const editing = !!opts.editing;
  const parts = partitionResults(results);
  const nonStandardAllowed =
    ![
      opts.allowNonStandard,
      opts.includeNonStandard,
      opts.addAnyway,
      opts.confirmedNonStandard,
      opts.nonStandardConfirmed,
    ].some((v) => v === false);
  const isUnchangedStored = (r: T): boolean =>
    editing &&
    (opts.unchangedStored ? opts.unchangedStored(r) : r.storedUnchanged === true);
  if (
    results.length === 0 ||
    results.some((r) => !r.testName.trim()) ||
    results.some((r) => r.testId !== "" && !byId(r.testId)) ||
    results.some(rowTooLong) ||
    partitionResults(results).unconfirmed.length > 0 ||
    (!nonStandardAllowed &&
      parts.nonStandard.some((r) => !isUnchangedStored(r) && r.confirmedNonStandard !== true))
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
  // Whether a range-less non-standard row gets the "-" fallback. Add/OCR
  // paths always do; edit mode does only for rows known to be new/changed
  // (unchanged stored rows keep their absent range exactly as stored).
  const shouldSynthesizeRange = (r: T): boolean => {
    if (!editing) return true;
    if (opts.unchangedStored) return !opts.unchangedStored(r);
    if (typeof r.storedUnchanged === "boolean") return !r.storedUnchanged;
    return false;
  };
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
          : canonical || !shouldSynthesizeRange(r)
            ? {}
            : { referenceRange: "-" }),
      };
    }),
  };
}

/**
 * Title preview for the add-report form: exactly the title
 * `resolveReportSave` would save for these rows (panel-aware for
 * all-standard reports, name-derived otherwise, capped at 120 chars).
 * Returns "" when the rows are not savable yet (blank, unconfirmed,
 * unknown or overlong), so the form shows no preview then.
 */
export function previewReportTitle<T extends SaveableRow>(results: T[]): string {
  const resolved = resolveReportSave(results);
  return resolved.ok ? resolved.title : "";
}
