"use client";

// Add / edit report form (F7 redesign).
// - No title field: the title is derived (panel-aware) from the picked tests.
// - Horizontal result rows: Test name (wide) | Value | Unit | Reference range.
//   Selecting a catalog test backfills unit + reference range and marks them
//   "auto"; editing a field clears the auto mark. Rows can be added/removed.
// - Sanity hints are advisory only and never block saving.
// - Edit mode: `initial` prefills date/lab/notes/results from the stored
//   report; rows resolve back to catalog ids via closestCatalog.
// State is local; the parent submits via onSubmit(payload) (POST or PUT).

import { useId, useMemo, useState, type FormEvent } from "react";
import { TEST_CATALOG, exactCatalogTest, isNonStandardTest, isSanityWarning, partitionResults, deriveReportTitleForTests, type CatalogTest } from "@/lib/data/tests-catalog";
import { NonStandardTestsDialog } from "./NonStandardTestsDialog";
import { planNonStandardSave, resolveNonStandardSave } from "./report-save";
import { dateIso } from "./format";
import { TestSelect } from "./TestSelect";
import { t } from "@/lib/i18n/strings";
import { reportT } from "@/lib/i18n/reports";

// A result row carries a catalog `testId` (uniformity: every row must resolve
// to a catalog entry). `testName` is the canonical catalog name at save time;
// the parent maps rows to API ResultInput (testName/value/unit/referenceRange).
// `unitAuto`/`rangeAuto` are UI-only: the field was backfilled from the catalog
// and can be freely edited (which clears the auto mark).
export type ReportResult = {
  testId: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
};

export type ReportPayload = {
  title?: string;
  reportDate: string;
  labName?: string;
  notes?: string;
  results: ReportResult[];
};

export type ReportInitial = {
  title?: string;
  reportDate: string;
  labName?: string | null;
  notes?: string | null;
  results: Array<Pick<ReportResult, "testName" | "value" | "unit" | "referenceRange">>;
};

type EditorRow = {
  key: string;
  testId: string;
  testName: string;
  value: string;
  unit: string;
  referenceRange: string;
  unitAuto: boolean;
  rangeAuto: boolean;
  /**
   * Edit mode only: the row exactly as loaded from the stored report.
   * Present on rows prefilled from `initial` and preserved across edits,
   * so an untouched stored row can be told apart from a newly added or
   * changed one at save time.
   */
  stored?: { testName: string; value: string; unit: string; referenceRange: string };
};

type AddReportFormProps = {
  busy: boolean;
  onSubmit: (payload: ReportPayload) => void;
  onCancel: () => void;
  /** Present in edit mode: the stored report's values, prefilled. */
  initial?: ReportInitial;
};

const MAX_SUGGESTIONS = 8;
const MAX_ROWS = 30;

function rowKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `row-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function emptyRow(): EditorRow {
  return { key: rowKey(), testId: "", testName: "", value: "", unit: "", referenceRange: "", unitAuto: false, rangeAuto: false };
}

export function AddReportForm({ busy, onSubmit, onCancel, initial }: AddReportFormProps) {
  const listboxId = useId();

  // Edit prefill: map stored rows back to catalog ids (uniformity).
  const [rows, setRows] = useState<EditorRow[]>(() => {
    if (initial) {
      return initial.results.map((r) => {
        const match = exactCatalogTest(r.testName);
        return {
          key: rowKey(),
          testId: match?.id ?? "",
          testName: r.testName,
          value: r.value,
          unit: r.unit ?? "",
          referenceRange: r.referenceRange ?? "",
          unitAuto: false,
          rangeAuto: false,
          stored: {
            testName: r.testName,
            value: r.value,
            unit: r.unit ?? "",
            referenceRange: r.referenceRange ?? "",
          },
        };
      });
    }
    return [emptyRow()];
  });
  const [reportDate, setReportDate] = useState(() => initial?.reportDate ?? dateIso(0));
  const [labName, setLabName] = useState(() => initial?.labName ?? "");
  const [notes, setNotes] = useState(() => initial?.notes ?? "");
  const [saveError, setSaveError] = useState("");
  const [pendingNonStandard, setPendingNonStandard] = useState(false);
  const [title, setTitle] = useState(initial?.title ?? "");

  const suggestions = useMemo(() => TEST_CATALOG.slice(0, MAX_SUGGESTIONS), []);

  function patchRow(key: string, patch: Partial<EditorRow>) {
    setSaveError("");
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function pickTest(key: string, test: CatalogTest) {
    patchRow(key, {
      testId: test.id,
      testName: test.name,
      unit: test.unit,
      referenceRange: test.referenceRange,
      unitAuto: test.unit !== "",
      rangeAuto: true,
    });
  }

  function addRow() {
    setRows((prev) => (prev.length >= MAX_ROWS ? prev : [...prev, emptyRow()]));
  }

  function removeRow(key: string) {
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  function meaningfulRows(): EditorRow[] {
    // Fully untouched rows are ignored; everything else must be complete.
    return rows.filter(
      (r) => r.testId !== "" || r.testName.trim() !== "" || r.value.trim() !== "" || r.unit.trim() !== "" || r.referenceRange.trim() !== "",
    );
  }

  // Edit mode: a stored row left exactly as loaded needs no add-anyway
  // decision. A row added during editing, or a stored row changed in any
  // field (name, value, unit, range), is treated as new and does need one.
  function isUnchangedStored(row: EditorRow): boolean {
    return (
      !!row.stored &&
      row.testName.trim() === row.stored.testName.trim() &&
      row.value.trim() === row.stored.value.trim() &&
      row.unit.trim() === row.stored.unit.trim() &&
      row.referenceRange.trim() === row.stored.referenceRange.trim()
    );
  }

  const editSaveOpts = initial ? { unchangedStored: isUnchangedStored } : {};

  function doSubmit(rowsToSave: EditorRow[]) {
    setPendingNonStandard(false);
    setSaveError("");
    onSubmit({
      ...(initial && title.trim() ? { title: title.trim() } : {}),
      reportDate,
      ...(labName.trim() ? { labName: labName.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      results: rowsToSave.map((r) => ({
        testId: r.testId,
        testName: r.testName.trim(),
        value: r.value.trim(),
        ...(r.unit.trim() ? { unit: r.unit.trim() } : {}),
        ...(r.referenceRange.trim() ? { referenceRange: r.referenceRange.trim() } : {}),
      })),
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate) || reportDate > dateIso(0) || Number.isNaN(new Date(`${reportDate}T00:00:00`).getTime())) { setSaveError(reportT("dateError")); return; }
    const meaningful = meaningfulRows();
    if (meaningful.length === 0) return;
    // Partition FIRST: a typed name that exactly matches a catalog entry
    // still needs a pick, but a name with NO catalog entry must not block
    // saving the other rows. Standard rows are validated now; non-standard
    // rows are validated only if the user chooses "add anyway" at the alert
    // (an incomplete non-standard row can always be skipped instead). In
    // edit mode the dialog is needed only for non-standard rows that are
    // new or changed since loading — untouched stored rows pass through
    // as written, and "Skip" keeps them (see report-save.ts).
    const plan = planNonStandardSave(meaningful, editSaveOpts);
    if (plan.kind === "error") {
      setSaveError(plan.reason === "emptyValue" ? t("ocr.error.emptyValue") : t("error.pickTests"));
      return;
    }
    if (plan.kind === "dialog") {
      setPendingNonStandard(true);
      return;
    }
    doSubmit(plan.rows);
  }

  function resolveNonStandard(includeNonStandard: boolean) {
    const resolution = resolveNonStandardSave(meaningfulRows(), includeNonStandard, editSaveOpts);
    setPendingNonStandard(false);
    if (resolution.kind === "error") {
      setSaveError(resolution.reason === "emptyValue" ? t("ocr.error.emptyValue") : t("error.pickTests"));
      return;
    }
    doSubmit(resolution.rows);
  }

  const titleTests = rows.filter((r) => r.testId).map((r) => r.testId);
  const willSave = titleTests.length > 0 ? deriveReportTitleForTests(titleTests) : "";
  const parts = partitionResults(rows.filter((r) => r.testName.trim() || r.testId));
  // The banner promises an add-anyway/skip decision, so it shows only when
  // such a decision is actually pending (in edit mode: new/changed rows).
  const pendingRows = parts.nonStandard.filter((r) => !initial || !isUnchangedStored(r));
  const hasNonStandard = pendingRows.length > 0;
  const dialogParts = partitionResults(meaningfulRows());
  const dialogPending = dialogParts.nonStandard.filter((r) => !initial || !isUnchangedStored(r));
  const dialogKeptCount =
    dialogParts.standard.length +
    dialogParts.nonStandard.filter((r) => !!initial && isUnchangedStored(r)).length;
  const valid = !busy && reportDate && rows.some((r) => (r.testId || r.testName.trim()) && r.value.trim());

  return (
    <form className="app-form" onSubmit={handleSubmit} noValidate>
      {initial && <p className="form-editing-note">{t("form.editingNote")}</p>}
      {initial && <><label className="auth-card__label" htmlFor="report-title">{reportT("title")}</label><div className="field"><input id="report-title" value={title} maxLength={120} onChange={e=>{setSaveError("");setTitle(e.target.value);}}/></div></>}

      {willSave && !initial && (
        <p className="form-title-preview">
          {t("form.willSave")} <strong>{willSave}</strong>
        </p>
      )}

      <label className="auth-card__label" htmlFor="reportDate">{t("form.dateLabel")}</label>
      <div className="field reports-date-field">
        <input
          id="reportDate"
          type="date"
          value={reportDate}
          onChange={(e) => { setSaveError(""); setReportDate(e.target.value); }}
          required
          max={dateIso(0)}
        />
      </div>
      <div className="quick-chips" role="group" aria-label={t("form.quickDate")}>
        <button type="button" className="chip-btn" onClick={() => { setSaveError(""); setReportDate(dateIso(0)); }}>{t("form.today")}</button>
        <button type="button" className="chip-btn" onClick={() => { setSaveError(""); setReportDate(dateIso(1)); }}>{t("form.yesterday")}</button>
      </div>

      <label className="auth-card__label" htmlFor="labName">{t("form.labLabel")}</label>
      <div className="field">
        <input id="labName" maxLength={120} value={labName} placeholder={reportT("labPlaceholder")} aria-describedby="lab-example" onChange={(e) => { setSaveError(""); setLabName(e.target.value); }} />
      </div>
      <p id="lab-example" className="field__hint">{reportT("labExample")}</p>

      <fieldset className="app-result-fieldset">
        <legend>{t("form.resultsLegend")}</legend>
        {hasNonStandard && (
          <p className="test-nonstandard-banner" role="status">{t("nonstandard.banner")}</p>
        )}

        <div className="result-rows">
          {rows.map((row, i) => {
            const sanity = row.testId && row.value.trim() && isSanityWarning(row.testId, row.value, row.unit.trim() || undefined);
            const nonStandard = isNonStandardTest(row.testId, row.testName);
            const storedUnchanged = !!initial && nonStandard && isUnchangedStored(row);
            const shownName = row.testId ? row.testName : row.testName || t("form.testLabel");
            return (
              <div key={row.key} className="result-row">
                <div className="result-row__cell result-row__cell--test">
                  <span className="auth-card__label" id={`${listboxId}-label-${row.key}`}>{t("form.testLabel")}</span>
                  {initial && !row.testId ? <div className={nonStandard ? "field field--invalid" : "field"}><input aria-invalid={nonStandard || undefined} aria-label={reportT("unknown")} value={row.testName} maxLength={120} onChange={e=>patchRow(row.key,{testName:e.target.value, testId:exactCatalogTest(e.target.value)?.id ?? ""})}/></div> : <TestSelect
                    invalid={nonStandard}
                    onQueryChange={(q) => patchRow(row.key, { testName: q })}
                    value={row.testId}
                    seedQuery={row.testName}
                    suggestions={suggestions}
                    labelledBy={`${listboxId}-label-${row.key}`}
                    placeholder={t("form.testPlaceholder")}
                    noMatchText={t("form.testNoMatch", { query: row.testName.trim() })}
                    changeAria={t("form.changeTest", { name: shownName })}
                    clearAria={t("form.pickTest")}
                    onChange={(t2) => {
                      if (t2) pickTest(row.key, t2);
                      else patchRow(row.key, { testId: "", testName: "", unit: "", referenceRange: "", unitAuto: false, rangeAuto: false });
                    }}
                  />}
                  {nonStandard && <p className="test-nonstandard-note" role="status">{storedUnchanged ? t("nonstandard.storedNote") : t("nonstandard.note")}</p>}
                </div>
                <div className="result-row__cell">
                  <label className="auth-card__label" htmlFor={`row-value-${row.key}`}>{t("form.valueLabel")}</label>
                  <div className="field">
                    <input
                      id={`row-value-${row.key}`}
                      aria-label={t("form.valueAria", { test: shownName })}
                      maxLength={120}
                      value={row.value}
                      onChange={(e) => patchRow(row.key, { value: e.target.value })}
                    />
                  </div>
                </div>
                <div className="result-row__cell">
                  <label className="auth-card__label" htmlFor={`row-unit-${row.key}`}>
                    {t("form.unitLabel")}
                    {row.unitAuto && <span className="auto-badge" title={t("form.autoAria")} aria-label={t("form.autoAria")}>{t("form.autoBadge")}</span>}
                  </label>
                  <div className="field">
                    <input
                      id={`row-unit-${row.key}`}
                      className={row.unitAuto ? "cell-input--auto" : undefined}
                      aria-label={t("form.unitAria", { test: shownName })}
                      maxLength={40}
                      value={row.unit}
                      onChange={(e) => patchRow(row.key, { unit: e.target.value, unitAuto: false })}
                    />
                  </div>
                </div>
                <div className="result-row__cell">
                  <label className="auth-card__label" htmlFor={`row-range-${row.key}`}>
                    {t("form.rangeLabel")}
                    {row.rangeAuto && <span className="auto-badge" title={t("form.autoAria")} aria-label={t("form.autoAria")}>{t("form.autoBadge")}</span>}
                  </label>
                  <div className="field">
                    <input
                      id={`row-range-${row.key}`}
                      className={row.rangeAuto ? "cell-input--auto" : undefined}
                      aria-label={t("form.rangeAria", { test: shownName })}
                      maxLength={120}
                      value={row.referenceRange}
                      onChange={(e) => patchRow(row.key, { referenceRange: e.target.value, rangeAuto: false })}
                    />
                  </div>
                </div>
                <div className="result-row__cell result-row__cell--remove">
                  <button
                    type="button"
                    className="result-row__remove"
                    onClick={() => removeRow(row.key)}
                    aria-label={`${t("form.removeRow")} ${i + 1}`}
                  >
                    ×
                  </button>
                </div>

                {sanity && (
                  <p className="result-row__hint" role="status">
                    {t("error.sanity", { test: row.testName })}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <button className="button result-rows__add" type="button" onClick={addRow} disabled={rows.length >= MAX_ROWS}>
          {t("form.addRow")}
        </button>
      </fieldset>

      <label className="auth-card__label" htmlFor="notes">{t("form.notesLabel")}</label>
      <div className="field">
        <textarea id="notes" maxLength={2000} rows={3} value={notes} onChange={(e) => { setSaveError(""); setNotes(e.target.value); }} />
      </div>

      {saveError && <p className="field__hint field__hint--error" role="alert">{saveError}</p>}

      <div className="form-actions">
        <button className="button button--primary app-card__submit" type="submit" disabled={!valid}>
          {busy ? t("form.saving") : t("form.save")}
        </button>
        <button className="button app-card__submit" type="button" onClick={onCancel} disabled={busy}>
          {t("form.cancel")}
        </button>
      </div>
      <p className="auth-card__note">{t("form.syntheticNote")}</p>
      {pendingNonStandard && (
        <NonStandardTestsDialog
          names={dialogPending.map((r) => r.testName.trim())}
          canSkip={dialogKeptCount > 0}
          busy={busy}
          onAddAnyway={() => resolveNonStandard(true)}
          onSkip={() => resolveNonStandard(false)}
          onCancel={() => setPendingNonStandard(false)}
        />
      )}
    </form>
  );
}
