"use client";

// WAVE-8/9 care center (diabetes / hypertension tabs).
// Pure observation UI over the reports the parent already loaded:
// - Quick sugar entry: date + optional time (now defaults), pre-meal /
//   post-meal / fasting / random context, value + unit. TID guidance without
//   medical recommendations. Several readings per day supported (time orders
//   them).
// - Real trend charts (TrendChart): true date(+time) x positions, labelled
//   axes, point dots with title detail, legend, single-point support; BP
//   systolic + diastolic share one value axis.
// - Edit in place: history rows open the form pre-filled and save through
//   onUpdate(reportId, input), preserving unrelated results, names, units and
//   reference ranges (never collapsing a mixed report).
// - Add persists through onSave (existing report API). Persistence goes ONLY
//   through the parent callbacks; no browser persistence, no local health
//   storage.
// No reference ranges, no diagnostic flags — plain observation language only.

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import type { Report } from "@/lib/api/client";
import {
  baseUpdateFields,
  collectBpEntries,
  collectGlucoseEntries,
  collectHba1cEntries,
  groupGlucoseSeries,
  inWindow,
  CARE_WINDOWS,
  GLUCOSE_TEST_NAMES,
  HBA1C_TEST_NAME,
  SYSTOLIC_TEST_NAME,
  DIASTOLIC_TEST_NAME,
  PULSE_TEST_NAME,
  HBA1C_UNIT,
  BP_UNIT,
  PULSE_UNIT,
  normalizeTime,
  summarizeBp,
  summarizeSeries,
  withReplacedResults,
  type BpEntry,
  type CareWindow,
  type GlucoseContext,
} from "@/lib/data/care";
import { careT } from "@/lib/i18n/care";
import { dateIso, formatDate } from "./format";
import TrendChart, { type TrendChartPoint, type TrendChartSeries } from "./TrendChart";

export type CareKind = "diabetes" | "hypertension";

/**
 * Save/update input shape. The API client's `createReport`/`updateReport`
 * take this inline (there is no named CreateReportInput type in
 * lib/api/client.ts), so this component defines the shape and the parent maps
 * it onto the client. measurementTime is the explicit HH:mm reading time
 * (absent = untimed). labName/notes are omitted: care readings don't set them.
 */
export type CareReportInput = {
  labName?: string;
  notes?: string;
  title: string;
  reportDate: string;
  measurementTime?: string;
  results: Array<{ testName: string; value: string; unit?: string; referenceRange?: string }>;
};

export type CareCenterProps = {
  kind: CareKind;
  reports: Report[];
  onSave: (input: CareReportInput) => Promise<void>;
  /** Update an existing report in place (parent calls client.updateReport). */
  onUpdate: (reportId: string, input: CareReportInput) => Promise<void>;
  /** Optional: delete the whole report a reading belongs to. */
  onDelete?: (reportId: string) => Promise<void>;
};

type GlucoseFormType = "glucose" | "hba1c";
type FieldErrors = Partial<Record<"date" | "time" | "value" | "systolic" | "diastolic" | "pulse", string>>;

/** Which saved reading the form is currently editing. */
type EditTarget = {
  reportId: string;
  /** Original stored time (null = untimed report). */
  time: string | null;
  kind: "glucose" | "hba1c" | "bp";
  /** Result index of the edited glucose/HbA1c measurement. */
  resultIndex?: number;
  /** BP entry with its systolic/diastolic/pulse result indices. */
  bpEntry?: BpEntry;
};

const CONTEXT_KEY: Record<GlucoseContext, string> = {
  fasting: "fasting",
  "pre-meal": "preMeal",
  "post-meal": "postMeal",
  random: "random",
  unspecified: "unspecified",
};

function fmtGlucose(value: number, unit: "mg/dL" | "mmol/L"): string {
  void unit; return String(value);
}
function fmtHba1c(value: number): string {
  return String(value);
}
/** Current local time as HH:mm (quick-entry default). */
function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function CareCenter({ kind, reports, onSave, onUpdate, onDelete }: CareCenterProps) {
  const today = dateIso(0);
  const formId = useId();
  const formRef=useRef<HTMLFormElement>(null);
  const aliveRef = useRef(true);
  const seqRef = useRef(0);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const [window_, setWindow_] = useState<CareWindow>(90);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyDelete, setBusyDelete] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState("");
  const [saveError, setSaveError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [editing, setEditing] = useState<EditTarget | null>(null);

  // Form state (in-memory only; cleared on submit/success/unmount).
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(nowTime()); // quick entry defaults to now
  const [glucoseType, setGlucoseType] = useState<GlucoseFormType>("glucose");
  const [context, setContext] = useState<GlucoseContext>("unspecified");
  const [unit, setUnit] = useState<"mg/dL" | "mmol/L">("mg/dL");
  const [value, setValue] = useState("");
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [pulse, setPulse] = useState("");

  useEffect(()=>{if(formOpen){formRef.current?.scrollIntoView({block:"start"});formRef.current?.querySelector<HTMLInputElement>('input')?.focus({preventScroll:true});}},[formOpen,editing]);

  // ── Derived data (pure helpers) ────────────────────────────────
  const glucoseEntries = useMemo(
    () => (kind === "diabetes" ? collectGlucoseEntries(reports) : []),
    [kind, reports],
  );
  const hba1cEntries = useMemo(
    () => (kind === "diabetes" ? collectHba1cEntries(reports) : []),
    [kind, reports],
  );
  const bpEntries = useMemo(
    () => (kind === "hypertension" ? collectBpEntries(reports) : []),
    [kind, reports],
  );

  const glucoseSeries = useMemo(() => groupGlucoseSeries(glucoseEntries), [glucoseEntries]);

  // Window counts across every series relevant to this tab.
  const windowCounts = useMemo(() => {
    const all: Array<{ date: string }> =
      kind === "diabetes" ? [...glucoseEntries, ...hba1cEntries] : bpEntries;
    const counts: Record<string, number> = {};
    for (const w of CARE_WINDOWS) counts[String(w)] = inWindow(all, w, today).length;
    return counts;
  }, [kind, glucoseEntries, hba1cEntries, bpEntries, today]);

  // ── Form helpers ───────────────────────────────────────────────
  function resetForm() {
    setDate(today);
    setTime(nowTime());
    setValue("");
    setSystolic("");
    setDiastolic("");
    setPulse("");
    setFieldErrors({});
    setSaveError("");
    setSavedMsg("");
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    resetForm();
  }

  /** Pre-fill the form from a saved reading and switch to edit mode. */
  function startEdit(target: EditTarget, prefill: {
    date: string;
    time: string | null;
    context?: GlucoseContext;
    unit?: "mg/dL" | "mmol/L";
    glucoseType?: GlucoseFormType;
    value?: number;
    systolic?: number;
    diastolic?: number;
    pulse?: number | null;
  }) {
    setSavedMsg("");
    setSaveError("");
    setEditing(target);
    setFormOpen(true);
    setDate(prefill.date);
    setTime(prefill.time ?? "");
    setFieldErrors({});
    if (target.kind === "glucose") {
      setGlucoseType("glucose");
      setContext(prefill.context ?? "unspecified");
      setUnit(prefill.unit ?? "mg/dL");
      setValue(reports.find(r=>r.id===target.reportId)?.results[target.resultIndex??-1]?.value ?? "");
    } else if (target.kind === "hba1c") {
      setGlucoseType("hba1c");
      setValue(reports.find(r=>r.id===target.reportId)?.results[target.resultIndex??-1]?.value ?? "");
    } else {
      setSystolic(prefill.systolic != null ? String(prefill.systolic) : "");
      setDiastolic(prefill.diastolic != null ? String(prefill.diastolic) : "");
      setPulse(prefill.pulse != null ? String(prefill.pulse) : "");
    }
  }

  function validate(): boolean {
    const errs: FieldErrors = {};
    if (!date) errs.date = careT("care.error.requiredField");
    else if (date > today) errs.date = careT("care.error.dateFuture");
    const t = normalizeTime(time || null);
    if (time && !t) errs.time = careT("care.error.requiredField");
    if (kind === "diabetes") {
      const v = value.trim();
      const n = Number(v);
      if (!v) errs.value = careT("care.error.required");
      else if (!Number.isFinite(n) || n <= 0) errs.value = careT("care.error.positive");
      else if (glucoseType === "hba1c" ? n > 20 : n > (unit === "mg/dL" ? 1000 : 55)) {
        errs.value = careT("care.error.tooLarge");
      }
    } else {
      const s = systolic.trim();
      const d = diastolic.trim();
      const p = pulse.trim();
      const sn = Number(s);
      const dn = Number(d);
      if (!s && !d) {
        errs.systolic = careT("care.error.bpRequired");
        errs.diastolic = careT("care.error.bpRequired");
      } else {
        if (!s) errs.systolic = careT("care.error.required");
        else if (!Number.isFinite(sn) || sn <= 0) errs.systolic = careT("care.error.positive");
        else if (sn > 300) errs.systolic = careT("care.error.tooLarge");
        if (!d) errs.diastolic = careT("care.error.required");
        else if (!Number.isFinite(dn) || dn <= 0) errs.diastolic = careT("care.error.positive");
        else if (dn > 250) errs.diastolic = careT("care.error.tooLarge");
        if (Number.isFinite(sn) && Number.isFinite(dn) && sn > 0 && dn > 0 && sn <= dn) {
          errs.diastolic = careT("care.error.bpPair");
        }
      }
      if (p) {
        const pn = Number(p);
        if (!Number.isFinite(pn) || pn <= 0) errs.pulse = careT("care.error.positive");
        else if (pn > 300) errs.pulse = careT("care.error.tooLarge");
      }
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  /** Fresh-reading input (add mode). */
  function buildAddInput(): CareReportInput {
    const t = normalizeTime(time || null);
    if (kind === "diabetes") {
      if (glucoseType === "glucose") {
        return {
          title: careT("care.reading.glucose", { context: careT(`care.form.context.${CONTEXT_KEY[context]}`) }),
          reportDate: date,
          measurementTime: t ?? undefined,
          results: [{ testName: GLUCOSE_TEST_NAMES[context], value: value.trim(), unit }],
        };
      }
      return {
        title: HBA1C_TEST_NAME,
        reportDate: date,
        measurementTime: t ?? undefined,
        results: [{ testName: HBA1C_TEST_NAME, value: value.trim(), unit: HBA1C_UNIT }],
      };
    }
    const results: CareReportInput["results"] = [
      { testName: SYSTOLIC_TEST_NAME, value: systolic.trim(), unit: BP_UNIT },
      { testName: DIASTOLIC_TEST_NAME, value: diastolic.trim(), unit: BP_UNIT },
    ];
    if (pulse.trim()) results.push({ testName: PULSE_TEST_NAME, value: pulse.trim(), unit: PULSE_UNIT });
    return { title: careT("care.reading.bp"), reportDate: date, measurementTime: t ?? undefined, results };
  }

  /**
   * In-place update input: keep every unrelated result, replace only the
   * edited measurement's results (correct BP pair indices), reuse the
   * report's title/date and explicit stored time.
   */
  function buildUpdateInput(report: Report): CareReportInput | null {
    const base = baseUpdateFields(report);
    const t = normalizeTime(time || null);
    if (!editing) return null;
    if (editing.kind === "glucose") {
      if (editing.resultIndex === undefined) return null;
      const newName = GLUCOSE_TEST_NAMES[context];
      const oldName = report.results[editing.resultIndex]?.testName;
      return {
        ...base,
        // Context change renames the result — regenerate the title to match.
        title: oldName && newName !== oldName
          ? careT("care.reading.glucose", { context: careT(`care.form.context.${CONTEXT_KEY[context]}`) })
          : base.title,
        reportDate: date,
        measurementTime: t ?? "", // "" clears the stored time
        results: withReplacedResults(report, [
          {
            index: editing.resultIndex,
            result: { testName: newName, value: value.trim(), unit },
          },
        ]),
      };
    }
    if (editing.kind === "hba1c") {
      if (editing.resultIndex === undefined) return null;
      return {
        ...base,
        reportDate: date,
        measurementTime: t ?? "",
        results: withReplacedResults(report, [
          { index: editing.resultIndex, result: { testName: HBA1C_TEST_NAME, value: value.trim(), unit: HBA1C_UNIT } },
        ]),
      };
    }
    // BP: replace the exact systolic/diastolic results; pulse replaced in
    // place, appended when newly entered, removed when cleared. A combined
    // "120/80" result (both indices equal) is rewritten as one combined
    // result under its original name instead of two replacements colliding.
    const entry = editing.bpEntry;
    if (!entry) return null;
    const reps: Array<{ index: number; result: { testName: string; value: string; unit?: string } }> = entry.systolicIndex === entry.diastolicIndex
      ? [{
          index: entry.systolicIndex,
          result: {
            testName: report.results[entry.systolicIndex]?.testName ?? SYSTOLIC_TEST_NAME,
            value: `${systolic.trim()}/${diastolic.trim()}`,
            unit: report.results[entry.systolicIndex]?.unit ?? BP_UNIT,
          },
        }]
      : [
          { index: entry.systolicIndex, result: { testName: SYSTOLIC_TEST_NAME, value: systolic.trim(), unit: BP_UNIT } },
          { index: entry.diastolicIndex, result: { testName: DIASTOLIC_TEST_NAME, value: diastolic.trim(), unit: BP_UNIT } },
        ];
    const removes: number[] = [];
    if (entry.pulseIndex !== null) {
      if (pulse.trim()) reps.push({ index: entry.pulseIndex, result: { testName: PULSE_TEST_NAME, value: pulse.trim(), unit: PULSE_UNIT } });
      else removes.push(entry.pulseIndex);
    } else if (pulse.trim()) {
      reps.push({ index: report.results.length, result: { testName: PULSE_TEST_NAME, value: pulse.trim(), unit: PULSE_UNIT } });
    }
    return {
      ...base,
      reportDate: date,
      measurementTime: t ?? "",
      results: withReplacedResults(report, reps, removes),
    };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSavedMsg("");
    setSaveError("");
    if (busy) return;
    if (!validate()) return;
    const seq = ++seqRef.current;
    setBusy(true);
    try {
      if (editing) {
        const report = reports.find((r) => r.id === editing.reportId);
        const input = report ? buildUpdateInput(report) : null;
        if (!input) throw new Error("stale-edit");
        await onUpdate(editing.reportId, input);
        if (!aliveRef.current || seq !== seqRef.current) return;
        setSavedMsg(careT("care.updated")); setFormOpen(false);
      } else {
        await onSave(buildAddInput());
        if (!aliveRef.current || seq !== seqRef.current) return;
        resetForm();
        setSavedMsg(careT("care.saved"));
        setFormOpen(false);
      }
      setEditing(null);
    } catch {
      if (!aliveRef.current || seq !== seqRef.current) return;
      // Error retains the draft (form stays open with values).
      setSaveError(editing ? careT("care.error.update") : careT("care.error.generic"));
    } finally {
      if (aliveRef.current && seq === seqRef.current) setBusy(false);
    }
  }

  async function removeEntry(reportId: string, resultIndices: number[]) {
    if (!onDelete || busy || busyDelete) return;
    if (!window.confirm(careT("care.delete.confirm"))) return;
    const report = reports.find((r) => r.id === reportId);
    if (!report) return;
    const seq = ++seqRef.current;
    setBusyDelete(reportId);
    setSavedMsg("");
    setSaveError("");
    try {
      const remaining = report.results.filter((_, i) => !resultIndices.includes(i));
      if (remaining.length === 0) {
        await onDelete(reportId);
      } else {
        // Multi-result report: remove only this reading's result(s) and
        // keep the unrelated results (never delete the whole report).
        await onUpdate(reportId, {
          ...baseUpdateFields(report),
          results: remaining.map((r) => ({
            testName: r.testName,
            value: r.value,
            ...(r.unit ? { unit: r.unit } : {}),
            ...(r.referenceRange ? { referenceRange: r.referenceRange } : {}),
          })),
        });
      }
      if (aliveRef.current && seq === seqRef.current) setSavedMsg(careT("care.deleted"));
    } catch {
      if (aliveRef.current && seq === seqRef.current) setSaveError(careT("care.error.generic"));
    } finally {
      if (aliveRef.current && seq === seqRef.current) setBusyDelete(null);
    }
  }

  // ── Render helpers ─────────────────────────────────────────────
  function changeText(change: number, unitStr: string, decimals = 0): string {
    const rounded = Number(change.toFixed(decimals));
    if (rounded === 0) return careT("care.change.unchanged");
    return `${rounded > 0 ? "+" : ""}${rounded} ${unitStr} ${careT("care.change.vs")}`;
  }

  const hasAnyData =
    kind === "diabetes" ? glucoseEntries.length + hba1cEntries.length > 0 : bpEntries.length > 0;

  function rangeEntries<T extends { date: string }>(entries: T[]): T[] {
    return [...inWindow(entries, window_, today)].reverse(); // newest first for display
  }

  function rangeCountLabel(count: number): string {
    return careT("care.count", { count });
  }

  const glucoseContextLabel: Record<GlucoseContext, string> = {
    fasting: careT("care.form.context.fasting"),
    "pre-meal": careT("care.form.context.preMeal"),
    "post-meal": careT("care.form.context.postMeal"),
    random: careT("care.form.context.random"),
    unspecified: careT("care.form.context.unspecified"),
  };

  return (
    <section className="app-card app-card--wide care-card" aria-labelledby={`care-${kind}-heading`}>
      <h1 id={`care-${kind}-heading`} className="app-card__title">
        {careT(kind === "diabetes" ? "care.title.diabetes" : "care.title.hypertension")}
      </h1>
      <p className="app-card__sub">{careT(kind === "diabetes" ? "care.sub.diabetes" : "care.sub.hypertension")}</p>

      {!hasAnyData && !formOpen && (
        <div className="care-empty">
          <p className="care-empty__title">{careT("care.empty.title")}</p>
          <p className="care-empty__body">{careT("care.empty.body")}</p>

        </div>
      )}

      {(
        <div className="care-toolbar">
          <button
            type="button"
            className="button button--primary care-add-btn"
            disabled={busy}
            aria-expanded={formOpen}
            onClick={() => (formOpen ? closeForm() : (setEditing(null), resetForm(), setFormOpen(true)))}
          >
            {formOpen ? careT("care.close") : careT(kind==="diabetes"?"care.quickSugar":"care.add")}
          </button>
          <div hidden={!hasAnyData} className="care-windows" role="group" aria-label={careT("care.window.label")}>
            {CARE_WINDOWS.map((w) => {
              const label = careT(w === 30 ? "care.window.30" : w === 90 ? "care.window.90" : "care.window.all");
              const count = windowCounts[String(w)];
              return (
                <button
                  key={String(w)}
                  type="button"
                  className={`care-window-btn${window_ === w ? " is-active" : ""}`}
                  aria-pressed={window_ === w}
                  onClick={() => setWindow_(w)}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {savedMsg&&!formOpen&&<p className="field__hint" role="status">{savedMsg}</p>}
      {formOpen && (
        <form ref={formRef} className="care-form" onSubmit={submit} noValidate>
          {editing && (
            <p className="care-form__editing" role="note">
              {careT("care.editing")}
              <button type="button" className="care-form__cancel" onClick={closeForm}>
                {careT("care.cancel")}
              </button>
            </p>
          )}

          <div className="care-form__grid">
            <div className="care-form__field">
              <label className="auth-card__label" htmlFor={`${formId}-date`}>{careT("care.form.dateLabel")}</label>
              <div className={`field${fieldErrors.date ? " field--error" : ""}`}>
                <input
                  id={`${formId}-date`}
                  type="date"
                  value={date}
                  max={today}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </div>
              {fieldErrors.date && <p className="field__hint field__hint--error" role="alert">{fieldErrors.date}</p>}
            </div>
            <div className="care-form__field">
              <label className="auth-card__label" htmlFor={`${formId}-time`}>
                {careT("care.form.timeLabel")} <span className="care-optional">{careT("care.form.timeOptional")}</span>
              </label>
              <div className={`field${fieldErrors.time ? " field--error" : ""}`}>
                <input
                  id={`${formId}-time`}
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </div>
              {fieldErrors.time && <p className="field__hint field__hint--error" role="alert">{fieldErrors.time}</p>}
            </div>
          </div>
          <p className="care-form__hint">{careT("care.form.timeHint")}</p>

          {kind === "diabetes" && (
            <>
              <div className="care-form__field">
                <span className="auth-card__label" id={`${formId}-gtype-label`}>{careT("care.form.glucoseType")}</span>
                <div className="care-segmented" role="radiogroup" aria-labelledby={`${formId}-gtype-label`}>
                  {(["glucose", "hba1c"] as const).map((gt) => (
                    <button
                      key={gt}
                      type="button"
                      role="radio"
                      aria-checked={glucoseType === gt}
                      aria-disabled={!!editing || undefined}
                      disabled={!!editing}
                      className={`care-segmented__btn${glucoseType === gt ? " is-active" : ""}`}
                      onClick={() => { if (!editing) setGlucoseType(gt); }}
                    >
                      {gt === "glucose" ? careT("care.form.glucose") : careT("care.form.hba1c")}
                    </button>
                  ))}
                </div>
              </div>

              {glucoseType === "glucose" && (
                <>
                  <div className="care-form__field">
                    <label className="auth-card__label" htmlFor={`${formId}-context`}>{careT("care.form.context")}</label>
                    <div className="field">
                      <select
                        id={`${formId}-context`}
                        value={context}
                        onChange={(e) => setContext(e.target.value as GlucoseContext)}
                      >
                        <option value="fasting">{careT("care.form.context.fasting")}</option>
                        <option value="pre-meal">{careT("care.form.context.preMeal")}</option>
                        <option value="post-meal">{careT("care.form.context.postMeal")}</option>
                        <option value="random">{careT("care.form.context.random")}</option>
                        <option value="unspecified">{careT("care.form.context.unspecified")}</option>
                      </select>
                    </div>
                  </div>
                  <div className="care-form__field">
                    <span className="auth-card__label" id={`${formId}-unit-label`}>{careT("care.form.unit")}</span>
                    <div className="care-segmented" role="radiogroup" aria-labelledby={`${formId}-unit-label`}>
                      {(["mg/dL", "mmol/L"] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          role="radio"
                          aria-checked={unit === u}
                          className={`care-segmented__btn${unit === u ? " is-active" : ""}`}
                          onClick={() => setUnit(u)}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="care-tid">
                    <p className="care-tid__title">{careT("care.form.tidTitle")}</p>
                    <p className="care-tid__body">{careT("care.form.tidBody")}</p>
                  </div>
                </>
              )}

              <div className="care-form__field">
                <label className="auth-card__label" htmlFor={`${formId}-value`}>
                  {glucoseType === "glucose"
                    ? `${careT("care.form.glucoseValue")} (${unit})`
                    : `${careT("care.form.hba1cValue")} (${HBA1C_UNIT})`}
                </label>
                <div className={`field${fieldErrors.value ? " field--error" : ""}`}>
                  <input
                    id={`${formId}-value`}
                    type="text"
                    inputMode="decimal"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder={glucoseType === "glucose" ? (unit === "mg/dL" ? "e.g. 110" : "e.g. 6.1") : "e.g. 5.8"}
                    required
                  />
                </div>
                {fieldErrors.value && <p className="field__hint field__hint--error" role="alert">{fieldErrors.value}</p>}
              </div>
            </>
          )}

          {kind === "hypertension" && (
            <>
              <div className="care-form__grid">
                <div className="care-form__field">
                  <label className="auth-card__label" htmlFor={`${formId}-systolic`}>{careT("care.form.systolic")}</label>
                  <div className={`field${fieldErrors.systolic ? " field--error" : ""}`}>
                    <input
                      id={`${formId}-systolic`}
                      type="text"
                      inputMode="numeric"
                      value={systolic}
                      onChange={(e) => setSystolic(e.target.value)}
                      placeholder="e.g. 120"
                      required
                    />
                  </div>
                  {fieldErrors.systolic && <p className="field__hint field__hint--error" role="alert">{fieldErrors.systolic}</p>}
                </div>
                <div className="care-form__field">
                  <label className="auth-card__label" htmlFor={`${formId}-diastolic`}>{careT("care.form.diastolic")}</label>
                  <div className={`field${fieldErrors.diastolic ? " field--error" : ""}`}>
                    <input
                      id={`${formId}-diastolic`}
                      type="text"
                      inputMode="numeric"
                      value={diastolic}
                      onChange={(e) => setDiastolic(e.target.value)}
                      placeholder="e.g. 80"
                      required
                    />
                  </div>
                  {fieldErrors.diastolic && <p className="field__hint field__hint--error" role="alert">{fieldErrors.diastolic}</p>}
                </div>
              </div>
              <div className="care-form__field">
                <label className="auth-card__label" htmlFor={`${formId}-pulse`}>
                  {careT("care.form.pulse")} <span className="care-optional">{careT("care.form.pulseOptional")}</span>
                </label>
                <div className={`field${fieldErrors.pulse ? " field--error" : ""}`}>
                  <input
                    id={`${formId}-pulse`}
                    type="text"
                    inputMode="numeric"
                    value={pulse}
                    onChange={(e) => setPulse(e.target.value)}
                    placeholder="e.g. 72"
                  />
                </div>
                {fieldErrors.pulse && <p className="field__hint field__hint--error" role="alert">{fieldErrors.pulse}</p>}
              </div>
            </>
          )}

          {savedMsg && <p className="field__hint" role="status">{savedMsg}</p>}
          {saveError && <p className="field__hint field__hint--error" role="alert">{saveError}</p>}

          <button className="button button--primary care-form__submit" type="submit" disabled={busy}>
            {busy
              ? editing ? careT("care.updating") : careT("care.saving")
              : editing ? careT("care.update") : careT("care.save")}
          </button>
        </form>
      )}

      {kind === "diabetes" && glucoseSeries.length === 0 && hba1cEntries.length === 0 && (
        <p className="care-note">{careT("care.obs.note")}</p>
      )}

      {/* ── Diabetes series blocks ─────────────────────────────── */}
      {kind === "diabetes" && (
        <>
          {glucoseSeries.map((series) => {
            const inRange = rangeEntries(series.entries);
            const summary = summarizeSeries(inWindow(series.entries, window_, today), (e) => e.value);
            const label =
              careT(`care.series.${series.context}.${series.unit === "mg/dL" ? "mgdl" : "mmol"}` as const);
            const chartPoints: TrendChartPoint[] = [...inWindow(series.entries, window_, today)].map((e) => ({
              date: e.date,
              time: e.time,
              value: e.value,
            }));
            const chartSeries: TrendChartSeries[] = [{ name: label, points: chartPoints, tone: "ink" }];
            return (
              <div className="care-block" key={series.key}>
                <h2 className="care-block__title">{label}</h2>
                {summary.latest === null ? (
                  <p className="care-block__empty">{careT("care.latest.none")}</p>
                ) : (
                  <>
                    <p className="care-block__latest">
                      <span className="care-block__value">{fmtGlucose(summary.latest, series.unit)}</span>
                      <span className="care-block__unit">{series.unit}</span>
                      {summary.latestDate && <span className="care-block__date">{formatDate(summary.latestDate)}</span>}
                    </p>
                    <p className="care-block__meta">
                      {rangeCountLabel(summary.count)}
                      {summary.change !== null && (
                        <> · {changeText(summary.change, series.unit, series.unit === "mmol/L" ? 1 : 0)}</>
                      )}
                    </p>
                    <TrendChart series={chartSeries} unit={series.unit} ariaLabel={careT("care.trend.label", { label })} />
                    <ul className="care-history">
                      {inRange.map((e) => (
                        <li className="care-history__row" key={`${e.reportId}-${e.resultIndex}`}>
                          <span className="care-history__date">
                            {formatDate(e.date)}
                            {e.time ? ` · ${e.time}` : ""}
                          </span>
                          <span className="care-history__value">
                            {fmtGlucose(e.value, e.unit)} {e.unit} · {glucoseContextLabel[e.context]}
                          </span>
                          <span className="care-history__flag">
                            {e === inRange[0] ? careT("care.history.latest") : ""}
                          </span>
                          <span className="care-history__actions">
                            <button
                              type="button"
                              className="care-history__edit"
                              disabled={busy}
                          aria-label={`${careT("care.history.edit")}: ${e.value} ${e.unit}, ${formatDate(e.date)}`}
                              onClick={() =>
                                startEdit(
                                  { reportId: e.reportId, time: e.time, kind: "glucose", resultIndex: e.resultIndex },
                                  { date: e.date, time: e.time, context: e.context, unit: e.unit, value: e.value },
                                )
                              }
                            >
                              {careT("care.edit")}
                            </button>
                            {onDelete && (
                              <button
                                type="button"
                                className="care-history__edit care-history__edit--danger"
                                disabled={busyDelete === e.reportId}
                                onClick={() => removeEntry(e.reportId, [e.resultIndex])}
                              >
                                {busyDelete === e.reportId ? careT("care.deleting") : careT("care.delete")}
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            );
          })}

          {hba1cEntries.length > 0 && (
            <div className="care-block">
              <h2 className="care-block__title">{careT("care.series.hba1c")}</h2>
              {(() => {
                const inRange = rangeEntries(hba1cEntries);
                const summary = summarizeSeries(inWindow(hba1cEntries, window_, today), (e) => e.value);
                if (summary.latest === null) return <p className="care-block__empty">{careT("care.latest.none")}</p>;
                const chartPoints: TrendChartPoint[] = [...inWindow(hba1cEntries, window_, today)].map((e) => ({
                  date: e.date,
                  time: e.time,
                  value: e.value,
                }));
                return (
                  <>
                    <p className="care-block__latest">
                      <span className="care-block__value">{fmtHba1c(summary.latest)}</span>
                      <span className="care-block__unit">{HBA1C_UNIT}</span>
                      {summary.latestDate && <span className="care-block__date">{formatDate(summary.latestDate)}</span>}
                    </p>
                    <p className="care-block__meta">
                      {rangeCountLabel(summary.count)}
                      {summary.change !== null && <> · {changeText(summary.change, HBA1C_UNIT, 1)}</>}
                    </p>
                    <TrendChart
                      series={[{ name: careT("care.series.hba1c"), points: chartPoints, tone: "ink" }]}
                      unit={HBA1C_UNIT}
                      ariaLabel={careT("care.trend.label", { label: careT("care.series.hba1c") })}
                    />
                    <ul className="care-history">
                      {inRange.map((e) => (
                        <li className="care-history__row" key={`${e.reportId}-${e.resultIndex}`}>
                          <span className="care-history__date">
                            {formatDate(e.date)}
                            {e.time ? ` · ${e.time}` : ""}
                          </span>
                          <span className="care-history__value">{fmtHba1c(e.value)} {HBA1C_UNIT}</span>
                          <span className="care-history__flag">
                            {e === inRange[0] ? careT("care.history.latest") : ""}
                          </span>
                          <span className="care-history__actions">
                            <button
                              type="button"
                              className="care-history__edit"
                              disabled={busy}
                              aria-label={`${careT("care.history.edit")}: ${e.value} ${HBA1C_UNIT}, ${formatDate(e.date)}`}
                              onClick={() =>
                                startEdit(
                                  { reportId: e.reportId, time: e.time, kind: "hba1c", resultIndex: e.resultIndex },
                                  { date: e.date, time: e.time, value: e.value },
                                )
                              }
                            >
                              {careT("care.edit")}
                            </button>
                            {onDelete && (
                              <button
                                type="button"
                                className="care-history__edit care-history__edit--danger"
                                disabled={busyDelete === e.reportId}
                                onClick={() => removeEntry(e.reportId, [e.resultIndex])}
                              >
                                {busyDelete === e.reportId ? careT("care.deleting") : careT("care.delete")}
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                );
              })()}
            </div>
          )}
        </>
      )}

      {/* ── Hypertension block ─────────────────────────────────── */}
      {kind === "hypertension" && (
        <div className="care-block">
          <h2 className="care-block__title">{careT("care.series.bp")}</h2>
          {(() => {
            const inRange = rangeEntries(bpEntries);
            const summary = summarizeBp(inWindow(bpEntries, window_, today));
            if (!summary.latest) return <p className="care-block__empty">{careT("care.latest.none")}</p>;
            const chartPoints = (pick: (e: BpEntry) => number): TrendChartPoint[] =>
              [...inWindow(bpEntries, window_, today)].map((e) => ({ date: e.date, time: e.time, value: pick(e) }));
            return (
              <>
                <p className="care-block__latest">
                  <span className="care-block__value">
                    {summary.latest.systolic} / {summary.latest.diastolic}
                  </span>
                  <span className="care-block__unit">{BP_UNIT}</span>
                  {summary.latest.pulse !== null && (
                    <span className="care-block__date">· {summary.latest.pulse} {PULSE_UNIT}</span>
                  )}
                  <span className="care-block__date">{formatDate(summary.latest.date)}</span>
                </p>
                <p className="care-block__meta">
                  {rangeCountLabel(summary.count)}
                  {summary.systolicChange !== null && <> · {changeText(summary.systolicChange, BP_UNIT)}</>}
                </p>
                <TrendChart
                  series={[
                    { name: careT("care.chart.legend.systolic"), points: chartPoints((e) => e.systolic), tone: "ink" },
                    { name: careT("care.chart.legend.diastolic"), points: chartPoints((e) => e.diastolic), tone: "mauve" },
                  ]}
                  unit={BP_UNIT}
                  ariaLabel={careT("care.trend.label", { label: careT("care.series.bp") })}
                />
                <ul className="care-history">
                  {inRange.map((e: BpEntry) => (
                    <li className="care-history__row" key={e.reportId}>
                      <span className="care-history__date">
                        {formatDate(e.date)}
                        {e.time ? ` · ${e.time}` : ""}
                      </span>
                      <span className="care-history__value">
                        {e.systolic} / {e.diastolic} {BP_UNIT}
                        {e.pulse !== null ? ` · ${e.pulse} ${PULSE_UNIT}` : ""}
                      </span>
                      <span className="care-history__flag">
                        {e === inRange[0] ? careT("care.history.latest") : ""}
                      </span>
                      <span className="care-history__actions">
                        <button
                          type="button"
                          className="care-history__edit"
                          disabled={busy}
                          aria-label={`${careT("care.history.edit")}: ${e.systolic}/${e.diastolic} ${BP_UNIT}, ${formatDate(e.date)}`}
                          onClick={() =>
                            startEdit(
                              { reportId: e.reportId, time: e.time, kind: "bp", bpEntry: e },
                              { date: e.date, time: e.time, systolic: e.systolic, diastolic: e.diastolic, pulse: e.pulse },
                            )
                          }
                        >
                          {careT("care.edit")}
                        </button>
                        {onDelete && (
                          <button
                            type="button"
                            className="care-history__edit care-history__edit--danger"
                            onClick={() => removeEntry(e.reportId, [e.systolicIndex, e.diastolicIndex, ...(e.pulseIndex !== null ? [e.pulseIndex] : [])])}
                            disabled={busyDelete === e.reportId}
                          >
                            {busyDelete === e.reportId ? careT("care.deleting") : careT("care.delete")}
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
        </div>
      )}

      {hasAnyData && <p className="care-note">{careT("care.obs.note")}</p>}
    </section>
  );
}
