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
//   accepted as written with reference range "-" when none was given.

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
};

export type SavePlanError = "pickTests" | "emptyValue" | "deviceUnit";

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
  includeNonStandard: boolean,
  opts: SaveOptions<T> = {},
): NonStandardResolution<T> {
  const { standard, nonStandard, unconfirmed } = partitionResults(rows);
  if (!includeNonStandard) {
    const kept = rows.filter(
      (r) => standard.includes(r) || (opts.unchangedStored?.(r) && nonStandard.includes(r)),
    );
    if (kept.length === 0 || kept.some((r) => !r.testName.trim())) {
      return { kind: "error", reason: "pickTests" };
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
 * Rejects: no results, blank names, unknown non-empty testIds, and
 * unconfirmed rows (empty testId whose name exactly matches a catalog entry
 * — those must be deliberately picked, never silently persisted as
 * non-standard tests). Explicitly non-standard rows (empty testId, name with
 * no catalog entry) are accepted as written.
 *
 * Title: an explicit title wins; otherwise panel-aware titles apply when
 * every row is a valid catalog pick, and name-derived titles otherwise
 * (editing keeps this too). Result names are canonicalized from the catalog
 * except in edit mode, where the written names are preserved. Non-standard
 * rows without a reference range get "-".
 */
export function resolveReportSave<T extends SaveableRow>(
  results: T[],
  opts: { editing?: boolean; title?: string } = {},
): ResolvedReportSave {
  const editing = !!opts.editing;
  if (
    results.length === 0 ||
    results.some((r) => !r.testName.trim()) ||
    results.some((r) => r.testId !== "" && !byId(r.testId)) ||
    partitionResults(results).unconfirmed.length > 0
  ) {
    return { ok: false };
  }
  const allStandard = results.every((r) => byId(r.testId));
  const mappedNames = results.map((r) => ({
    testName: editing ? r.testName : (byId(r.testId)?.name ?? r.testName),
  }));
  const title =
    opts.title?.trim() ||
    (editing || !allStandard
      ? deriveReportTitle(mappedNames)
      : deriveReportTitleForTests(results.map((r) => r.testId)));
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
          : canonical
            ? {}
            : { referenceRange: "-" }),
      };
    }),
  };
}
