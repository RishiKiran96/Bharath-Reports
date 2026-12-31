"use client";

// "Add by photo" card — compact right-side OCR client flow (F7).
// - Selecting a photo/PDF starts processing immediately (no manual Read
//   tap): items move uploading → reading → done, shown per thumbnail and in
//   the status note. Multi-select photos/PDF; images are downscaled
//   in-browser (canvas), PDFs are sent whole (base64) — SEQUENTIALLY to
//   POST /api/v1/ocr/extract.
// - Files are processed in memory and never stored on our servers.
// - Failed photos get a per-photo Retry that reuses the SAME file. A
//   user-stopped run writes no draft and returns its items to Waiting with
//   Retry (the local file is still held in memory). Rejected PDFs also
//   offer a Retry. Items stranded in Waiting by Stop or by a superseding
//   run are NOT auto re-enqueued (that would silently re-upload files the
//   user may no longer want); instead a batch "retry waiting" control
//   appears once no run is in flight, re-processing all Waiting items.
// - Each accepted page becomes an editable OcrDraft with per-result remove;
//   drafts keep lab unit/range verbatim and are saved via the parent.
// All visible copy renders through t().

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  ApiClientError,
  type OcrExtractResponse,
  type OcrMime,
  type OcrReport,
} from "@/lib/api/client";
import { byId, isNonStandardTest, isSanityWarning, partitionResults, deriveReportTitleForTests, type CatalogTest } from "@/lib/data/tests-catalog";
import { NonStandardTestsDialog } from "./NonStandardTestsDialog";
import { planNonStandardSave, resolveNonStandardSave, type SavePlanError } from "./report-save";
import { dateIso, deriveReportTitle } from "./format";
import { hasPdfSignature } from "@/lib/data/upload";
import { TestSelect } from "./TestSelect";
import { t } from "@/lib/i18n/strings";
import { reportT } from "@/lib/i18n/reports";

const PDF_MAX_BYTES = 10 * 1024 * 1024; // 10 MiB, mirrors the server cap
const PDF_MIN_BYTES = 10 * 1024; // mirrors the server minimum
const IMAGE_MIN_BYTES = 10 * 1024; // mirrors the server minimum (decoded)

export type OcrQueueItem = {
  id: string;
  name: string;
  kind: "image" | "pdf";
  status: "idle" | "uploading" | "reading" | "done" | "rejected" | "error";
  previewUrl?: string;
  message?: string;
  /** Server error code for failed items (drives retry availability). */
  errorCode?: string;
};

export type OcrDraftResult = {
  testId: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
};

export type OcrDraft = {
  id: string;
  reportDate: string;
  measurementTime?: string;
  source?: OcrReport["source"];
  labName?: string;
  results: OcrDraftResult[];
  edited: boolean;
};

type OcrCardProps = {
  onTypeReport?: () => void;
  firstReport?: boolean;
  extract: (
    imageBase64: string,
    mimeType: OcrMime,
    signal?: AbortSignal,
  ) => Promise<OcrExtractResponse>;
  onSave: (draft: OcrDraft) => Promise<void>;
};

function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `ocr-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Race a signal-blind await (file slice/base64 reads, image decode, or an
 * extract wrapper that ignores the signal) against the run's AbortSignal.
 * Preparation steps never observe the signal themselves, so without this a
 * Stop pressed mid-preparation only takes effect once the read happens to
 * settle — the item sits on "Uploading…" with the file inputs still
 * disabled and no Retry. Racing rejects promptly with AbortError; the
 * underlying read finishes in the background and its late settlement is
 * absorbed by the race (already settled, so no unhandled rejection).
 */
function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  return Promise.race([promise, aborted]).finally(() => {
    if (onAbort) signal.removeEventListener("abort", onAbort);
  });
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("decode"));
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function downscaleToJpeg(img: HTMLImageElement, maxSize: number): { base64: string; mimeType: OcrMime } {
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(img, 0, 0, w, h);
  const base64 = canvas.toDataURL("image/jpeg", 0.85).replace(/^data:image\/jpeg;base64,/, "");
  return { base64, mimeType: "image/jpeg" };
}

async function readRawBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

async function startsWithPdfMagic(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  return hasPdfSignature(head);
}

function friendlyOcrError(e: unknown): string {
  if (e instanceof ApiClientError) {
    if (e.code === "ocr_unavailable") return t("ocr.error.unavailable");
    if (e.code === "pdf_no_text") return t("error.ocr.pdfNoText");
    if (e.code === "pdf_too_long") return t("error.ocr.pdfTooLong");
    if (e.code === "ocr_monthly_limit") return t("error.ocr.monthlyLimit");
    if (e.code === "ocr_busy") return t("error.ocr.busy");
    if (e.status === 401) return t("ocr.error.session");
    if (e.status === 429) return t("ocr.error.tooMany");
    if (e.status === 502 || e.status === 503) return t("ocr.error.busy");
    if (e.status === 415) return t("ocr.error.format");
    return t("ocr.error.generic");
  }
  return t("ocr.error.generic");
}

/**
 * Build an editable draft from an OCR report. Catalog matches are NEVER
 * auto-accepted: every result starts unconfirmed (testId "") so the user must
 * deliberately pick a catalog test before saving — except names with no
 * catalog entry at all, which are red-highlighted and resolved at save time
 * (add anyway as-is, or skip just those rows). The lab-provided
 * testName/value/unit/referenceRange are preserved verbatim — catalog typical
 * ranges must not overwrite them. Synthetic-only use.
 */
export function buildOcrDraft(report: OcrReport): OcrDraft {
  const source = report.source ?? (
    report.title === "Blood glucose reading" ? "glucometer" :
      report.title === "Blood pressure reading" ? "blood-pressure-monitor" : undefined
  );
  const results: OcrDraftResult[] = report.results.map((r) => ({
    testId: "",
    testName: r.testName,
    value: r.value ?? "",
    ...(r.unit ? { unit: r.unit } : {}),
    ...(r.referenceRange ? { referenceRange: r.referenceRange } : {}),
  }));
  return {
    id: uid(),
    reportDate: report.reportDate ?? (source ? "" : dateIso(0)),
    ...(source ? { source } : {}),
    ...(report.measurementTime ? { measurementTime: report.measurementTime } : {}),
    ...(report.labName ? { labName: report.labName } : {}),
    results,
    edited: false,
  };
}

export function OcrCard({ extract, onSave, onTypeReport, firstReport = false }: OcrCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const reportMenuRef = useRef<HTMLDivElement>(null);
  const addReportButtonRef = useRef<HTMLButtonElement>(null);
  const [ocrQueue, setOcrQueue] = useState<OcrQueueItem[]>([]);
  const [ocrDrafts, setOcrDrafts] = useState<OcrDraft[]>([]);
  const [processing, setProcessing] = useState(false);
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  /** Draft awaiting the add-anyway-or-skip decision for non-standard tests. */
  const [pendingNonStandardId, setPendingNonStandardId] = useState<string | null>(null);
  const previewUrls = useRef<Set<string>>(new Set());
  const filesRef = useRef<Map<string, File>>(new Map());
  // Current OCR run controller. Aborted on unmount (logout/session reset /
  // navigation) so late responses never write stale queue/draft state.
  const runRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  // Ids owned by the latest run. Superseding runs must not reset items the
  // new run is actively processing (see runQueueSignal's cleanup pass).
  const activeRunIdsRef = useRef<Set<string>>(new Set());
  // True between effect setup and cleanup. Gates saveDraft's post-await
  // success/catch/finally writes so none fire after unmount. StrictMode-safe:
  // the effect setup re-arms it after the mount-time cleanup+re-setup cycle.
  const mountedRef = useRef(true);

  useEffect(() => {
    if (!menuOpen) return;

    function dismissOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !reportMenuRef.current?.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", dismissOnOutsidePointer, true);
    return () => document.removeEventListener("pointerdown", dismissOnOutsidePointer, true);
  }, [menuOpen]);

  // Object URLs are session-only; revoke them all, drop captured files and
  // cancel in-flight OCR when the card unmounts (logout, session reset,
  // navigation) so nothing lingers in memory and no stale draft is written
  // late. The run id is bumped so a stale run finally can never flip
  // processing after unmount either.
  useEffect(() => {
    mountedRef.current = true;
    const urls = previewUrls.current;
    const files = filesRef.current;
    return () => {
      mountedRef.current = false;
      runRef.current?.abort();
      runRef.current = null;
      runIdRef.current += 1;
      files.clear();
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  function patchItem(id: string, patch: Partial<OcrQueueItem>) {
    setOcrQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function onOcrFiles(files: File[]) {
    const items: OcrQueueItem[] = files.map((f) => {
      const isPdf = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
      const id = uid();
      filesRef.current.set(id, f);
      const previewUrl = isPdf ? undefined : URL.createObjectURL(f);
      if (previewUrl) previewUrls.current.add(previewUrl);
      // Batch items behind the first are only queued: processItem patches
      // the active item to "uploading" when its turn comes.
      return { id, name: f.name, kind: isPdf ? "pdf" : "image", status: "idle", previewUrl };
    });
    setOcrQueue((prev) => [...prev, ...items]);
    // Auto-start: selecting a photo/PDF begins processing right away.
    void runQueueSignal(
      items.map((it) => it.id),
      items.map((it) => it.kind),
    );
  }

  async function processItem(id: string, signal: AbortSignal, runId: number, kind?: OcrQueueItem["kind"]) {
    const file = filesRef.current.get(id);
    const itemKind = kind ?? ocrQueue.find((it) => it.id === id)?.kind;
    if (!file) {
      if (!signal.aborted && runId === runIdRef.current) {
        patchItem(id, { status: "error", message: t("ocr.brokenImage") });
      }
      return;
    }
    // Show "Uploading…" while the file is prepared (downscale / base64),
    // then "Reading…" once it is actually sent for extraction below.
    if (!signal.aborted && runId === runIdRef.current) {
      patchItem(id, { status: "uploading", message: undefined, errorCode: undefined });
    }
    try {
      // Preparation awaits are raced with the signal (raceWithAbort) so an
      // abort landing mid-preparation rejects promptly instead of waiting
      // for a signal-blind read to settle; the re-checks after every await
      // cover the race where the read settled just before the abort landed.
      // Either way an abort must not fall through to extract() or to a
      // terminal status. Throwing AbortError routes through the catch below,
      // which returns the item to idle; the run finally does the same for
      // items never reached.
      const throwIfAborted = () => {
        if (!signal.aborted && runId === runIdRef.current) return;
        // Only a Stop of this very run (same run id, aborted signal) resets
        // the item to idle/Waiting with Retry. A superseding run or an
        // unmount bumped the run id: writing state then would clobber the
        // new run (or a torn-down card), so stay silent.
        if (signal.aborted && runId === runIdRef.current) {
          patchItem(id, { status: "idle", message: undefined, errorCode: undefined });
        }
        throw new DOMException("Aborted", "AbortError");
      };
      let base64: string;
      let mimeType: OcrMime;
      if (itemKind === "pdf") {
        if (file.size < PDF_MIN_BYTES) {
          if (!signal.aborted && runId === runIdRef.current) {
            patchItem(id, { status: "error", message: t("ocr.error.tooSmall"), errorCode: "too_small" });
          }
          return;
        }
        if (file.size > PDF_MAX_BYTES) {
          if (!signal.aborted && runId === runIdRef.current) {
            patchItem(id, { status: "error", message: t("ocr.pdfTooBig") });
          }
          return;
        }
        if (!(await raceWithAbort(startsWithPdfMagic(file), signal))) {
          throwIfAborted();
          patchItem(id, { status: "error", message: t("ocr.badFile") });
          return;
        }
        throwIfAborted();
        base64 = await raceWithAbort(readRawBase64(file), signal);
        mimeType = "application/pdf";
      } else {
        const img = await raceWithAbort(loadImage(file), signal);
        throwIfAborted();
        const downscaled = downscaleToJpeg(img, 1600);
        base64 = downscaled.base64;
        mimeType = downscaled.mimeType;
        if (Math.floor((base64.length * 3) / 4) < IMAGE_MIN_BYTES) {
          if (!signal.aborted && runId === runIdRef.current) {
            patchItem(id, { status: "error", message: t("ocr.error.tooSmall"), errorCode: "too_small" });
          }
          return;
        }
      }
      throwIfAborted();
      patchItem(id, { status: "reading", message: undefined, errorCode: undefined });
      const res = await raceWithAbort(extract(base64, mimeType, signal), signal);
      // Late response after cancel/unmount/reset: never write stale state.
      // A same-run Stop returns the item to Waiting here too (the extract
      // settled just before the abort landed), instead of leaving it in
      // "reading" for the run finally to rescue.
      if (signal.aborted || runId !== runIdRef.current) {
        if (signal.aborted && runId === runIdRef.current) {
          patchItem(id, { status: "idle", message: undefined, errorCode: undefined });
        }
        return;
      }
      if (res.rejected || !res.report) {
        patchItem(id, { status: "rejected", message: t("ocr.rejected") });
      } else {
        patchItem(id, { status: "done" });
        addDraft(res.report);
        filesRef.current.delete(id);
      }
    } catch (e) {
      // Cancellation is not a failure: stay silent and write nothing stale.
      // A user-stopped run returns the in-flight item to idle so it can be
      // retried instead of being stranded in "uploading"/"reading".
      if (e instanceof DOMException && e.name === "AbortError") {
        if (runId === runIdRef.current) patchItem(id, { status: "idle", message: undefined, errorCode: undefined });
        return;
      }
      if (signal.aborted || runId !== runIdRef.current) {
        // Aborted mid-preparation/reading with a non-AbortError (a read or
        // decode failure landing after Stop): same-run Stop still returns
        // the item to Waiting with Retry rather than stranding it.
        if (signal.aborted && runId === runIdRef.current) {
          patchItem(id, { status: "idle", message: undefined, errorCode: undefined });
        }
        return;
      }
      patchItem(id, {
        status: "error",
        message: friendlyOcrError(e),
        errorCode: e instanceof ApiClientError ? e.code : undefined,
      });
    }
  }

  /** Shared run wrapper: cancels any previous run, tracks the run id. */
  async function runQueueSignal(ids: string[], kinds?: OcrQueueItem["kind"][]) {
    if (ids.length === 0) return;
    // Claim ownership (and supersede the previous run id) BEFORE aborting:
    // the old run's catch/finally writes check the run id, and its cleanup
    // pass checks ownership, so neither may reset items this run owns — and
    // the old run must never observe this run's items as stray leftovers.
    const ownedIds = new Set(ids);
    activeRunIdsRef.current = ownedIds;
    const previousRunId = runIdRef.current;
    const runId = ++runIdRef.current;
    // Cancel any previous run before starting a new one (reset semantics).
    runRef.current?.abort();
    const ac = new AbortController();
    runRef.current = ac;
    // A previous run that was in flight when superseded leaves its active
    // items uploading/reading: its run-id-gated finally will not reset
    // them. Return only items the new run does not own to idle (Waiting
    // with Retry); items this run owns keep their status — processItem
    // patches them to uploading when their turn comes.
    if (previousRunId !== 0) {
      setOcrQueue((prev) =>
        prev.map((it) =>
          !ownedIds.has(it.id) && (it.status === "uploading" || it.status === "reading")
            ? { ...it, status: "idle" as const, message: undefined, errorCode: undefined }
            : it,
        ),
      );
    }
    setProcessing(true);
    try {
      for (let i = 0; i < ids.length; i += 1) {
        if (ac.signal.aborted) break;
        await processItem(ids[i], ac.signal, runId, kinds?.[i]);
      }
    } finally {
      // Items left mid-flight by Stop — or never reached in this batch —
      // return to idle (Retry is offered) instead of spinning forever.
      // Snapshot live ownership synchronously here: state updaters may run
      // eagerly or be deferred until render, possibly after ownership has
      // changed, so reading the ref inside the updater could either skip
      // this run's own stranded items (still claimed at eager time) or
      // flip items a newer run has since claimed. The snapshot is taken
      // before releasing our own claim, and a stale run keeps whatever a
      // superseding run owned at unwind time — it can never flip the live
      // item back to Waiting.
      const isLatestRun = runId === runIdRef.current;
      const ownedByNewerRun = isLatestRun ? new Set<string>() : new Set(activeRunIdsRef.current);
      // Only the latest run may clear the busy flag and release ownership
      // — a stale run must not flip UI state after a newer run took over.
      if (isLatestRun) {
        activeRunIdsRef.current = new Set();
        setProcessing(false);
      }
      setOcrQueue((prev) =>
        prev.map((it) =>
          ids.includes(it.id) && !ownedByNewerRun.has(it.id) && (it.status === "uploading" || it.status === "reading")
            ? { ...it, status: "idle" as const, message: undefined, errorCode: undefined }
            : it,
        ),
      );
    }
  }

  /** Per-photo retry: reuses the SAME file (never re-picking or re-upload).
   *  Reset to idle here and let processItem own the uploading transition:
   *  an optimistic uploading patch could strand a spinner if this run is
   *  immediately superseded before processItem's turn. */
  function retryItem(id: string) {
    patchItem(id, { status: "idle", message: undefined, errorCode: undefined });
    const kind = ocrQueue.find((it) => it.id === id)?.kind;
    void runQueueSignal([id], kind ? [kind] : undefined);
  }

  /** Batch recovery for items stranded in Waiting (Stop / superseded run):
   *  re-enqueues every Waiting item, reusing the same in-memory files. */
  function retryWaitingItems() {
    const waiting = ocrQueue.filter((it) => it.status === "idle");
    if (waiting.length === 0) return;
    void runQueueSignal(
      waiting.map((it) => it.id),
      waiting.map((it) => it.kind),
    );
  }

  function addDraft(report: OcrReport) {
    // Deliberate confirmation required: buildOcrDraft leaves every result
    // unconfirmed (testId "") — the user picks each test via TestSelect.
    // Lab unit/range preserved verbatim; save stays blocked until confirmed.
    setOcrDrafts((prev) => [...prev, buildOcrDraft(report)]);
  }

  function removeOcrItem(id: string) {
    setOcrQueue((prev) => {
      const item = prev.find((p) => p.id === id);
      if (item?.previewUrl) {
        URL.revokeObjectURL(item.previewUrl);
        previewUrls.current.delete(item.previewUrl);
      }
      return prev.filter((p) => p.id !== id);
    });
    filesRef.current.delete(id);
  }

  function handleFiles(e: ChangeEvent<HTMLInputElement>) {
    setMenuOpen(false);
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length > 0) onOcrFiles(files);
  }

  function draftSaveError(reason: SavePlanError): string {
    return reason === "emptyValue"
      ? t("ocr.error.emptyValue")
      : reason === "deviceUnit"
        ? t("ocr.error.deviceUnit")
        : t("error.pickTests");
  }

  async function saveDraft(id: string) {
    const draft = ocrDrafts.find((d) => d.id === id);
    if (!draft) return;
    // Partition FIRST (shared with AddReportForm): names matching a catalog
    // entry still need a deliberate pick; blank rows likewise. Standard-row
    // values (and device units) are validated now. Non-standard rows (no
    // catalog entry at all) must NOT block saving the standard results —
    // they are only validated if the user chooses "add anyway" below.
    const plan = planNonStandardSave(draft.results, { requireUnit: !!draft.source });
    if (plan.kind === "error") {
      setDraftError(draftSaveError(plan.reason));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.reportDate) || draft.reportDate > dateIso(0)) {
      setDraftError(t("ocr.error.badDate"));
      return;
    }
    if (draft.measurementTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.measurementTime)) {
      setDraftError(t("ocr.error.badTime"));
      return;
    }
    if (plan.kind === "dialog") {
      // Alert first: standard tests save now; the user decides about the
      // non-standard ones (add anyway as-is, or skip just those).
      setPendingNonStandardId(id);
      return;
    }
    await persistDraft(draft);
  }

  /** Add-anyway / Skip decision for the non-standard alert. */
  function resolveNonStandard(includeNonStandard: boolean) {
    const draft = ocrDrafts.find((d) => d.id === pendingNonStandardId);
    setPendingNonStandardId(null);
    if (!draft) return;
    // Skip saves the standard results only, however incomplete the red rows
    // are. Add anyway keeps every row exactly as written (the parent fills
    // reference range "-" where none was read) but validates them first.
    const resolution = resolveNonStandardSave(draft.results, includeNonStandard, {
      requireUnit: !!draft.source,
    });
    if (resolution.kind === "error") {
      setDraftError(draftSaveError(resolution.reason));
      return;
    }
    void persistDraft({ ...draft, results: resolution.rows });
  }

  async function persistDraft(draftToSave: OcrDraft) {
    const id = draftToSave.id;
    setSavingDraftId(id);
    setDraftError(null);
    try {
      await onSave(draftToSave);
      if (mountedRef.current) setOcrDrafts((prev) => prev.filter((d) => d.id !== id));
    } catch (e) {
      if (!mountedRef.current) return;
      setDraftError(
        e instanceof ApiClientError && e.status === 401
          ? t("ocr.error.session")
          : t("ocr.draft.saveError"),
      );
    } finally {
      if (mountedRef.current) setSavingDraftId(null);
    }
  }

  function onDiscardDraft(id: string) {
    setOcrDrafts((prev) => prev.filter((d) => d.id !== id));
  }

  /** Per-result remove (×) before save — drops the row from the draft. */
  function removeDraftResult(draftId: string, index: number) {
    setDraftError(null);
    setOcrDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId ? { ...d, edited: true, results: d.results.filter((_, i) => i !== index) } : d,
      ),
    );
  }

  function addDraftResult(draftId: string) {
    setDraftError(null);
    setOcrDrafts((prev) => prev.map((d) => d.id === draftId && d.results.length < 30
      ? { ...d, edited: true, results: [...d.results, { testId: "", testName: "", value: "" }] }
      : d));
  }

  function updateDraft(id: string, patch: Partial<Omit<OcrDraft, "id" | "edited">>) {
    setDraftError(null);
    setOcrDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch, edited: true } : d)));
  }

  function updateDraftResult(draftId: string, index: number, patch: Partial<OcrDraftResult>) {
    setDraftError(null);
    setOcrDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId
          ? { ...d, edited: true, results: d.results.map((r, i) => (i === index ? { ...r, ...patch } : r)) }
          : d,
      ),
    );
  }

  function onPickTest(draftId: string, index: number, test: CatalogTest | null) {
    setOcrDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId
          ? {
              ...d,
              edited: true,
              results: d.results.map((r, i) =>
                i === index ? { ...r, testId: test?.id ?? "", testName: test?.name ?? r.testName } : r,
              ),
            }
          : d,
      ),
    );
  }

  const pendingDraft = pendingNonStandardId ? ocrDrafts.find((d) => d.id === pendingNonStandardId) : undefined;
  const pendingParts = pendingDraft ? partitionResults(pendingDraft.results) : undefined;
  // Batch-level status announced once via the persistent live region
  // below (and shown visibly in the status note).
  const processingStatusText = processing
    ? ocrQueue.some((it) => it.status === "reading")
      ? t("ocr.reading")
      : ocrQueue.some((it) => it.status === "uploading")
        ? t("ocr.uploading")
        : ""
    : "";

  return (
    <section className={`ocr-card report-intake${firstReport ? " report-intake--first" : ""}`} aria-label={reportT("add")}>
      {/* Persistent live region (intentional): mounted from the first
          render (empty when idle) so the first uploading transition is
          announced — a region created together with its text is not
          reliably announced by screen readers. Uploading/reading
          transitions are announced once here, not per thumbnail, so a
          batch does not fire one announcement per file. Per-item final
          status (Waiting/Ready/Failed) remains visible text on each
          thumbnail for screen-reader navigation. */}
      <span className="visually-hidden" role="status">{processingStatusText}</span>
      <div className="report-add-wrap" ref={reportMenuRef} onKeyDown={event => {
        if (event.key === "Escape" && menuOpen) {
          event.preventDefault();
          setMenuOpen(false);
          addReportButtonRef.current?.focus();
        }
      }}>
      <button ref={addReportButtonRef} className={`button button--primary${firstReport ? " button--full" : ""}`} type="button" aria-expanded={menuOpen} aria-controls="report-add-options" onClick={()=>setMenuOpen(v=>!v)}>{firstReport ? t("records.empty.addFirst") : reportT("add")} <span aria-hidden="true">{menuOpen?"−":"+"}</span></button>
      {menuOpen && <div className="report-add-options" id="report-add-options" aria-label={reportT("choose")}>
        <p className="ocr-note">{t("ocr.subtitle")}</p>
        {onTypeReport&&<button className="button" type="button" onClick={()=>{setMenuOpen(false);onTypeReport();}}>{reportT("type")}</button>}
        <label className="button ocr-btn">
          {reportT("photo")}
          <input className="visually-hidden" type="file" accept="image/*" multiple onChange={handleFiles} disabled={processing} />
        </label>
        <label className="button ocr-btn">
          {reportT("camera")}
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" multiple onChange={handleFiles} disabled={processing} />
        </label>
        <label className="button ocr-btn">
          {reportT("pdf")}
          <input className="visually-hidden" type="file" accept=".pdf,application/pdf" multiple onChange={handleFiles} disabled={processing} />
        </label>
      </div>}
      </div>
      {(ocrQueue.length>0||ocrDrafts.length>0||draftError)&&<div className="report-intake__body">
      {processing && (
        <div className="ocr-actions">
          <button className="button" type="button" onClick={() => runRef.current?.abort()}>
            {t("ocr.stop")}
          </button>
        </div>
      )}
      {!processing && ocrQueue.some((it) => it.status === "idle") && (
        <div className="ocr-actions">
          <button className="button" type="button" onClick={retryWaitingItems}>
            {t("ocr.retryWaiting", { count: ocrQueue.filter((it) => it.status === "idle").length })}
          </button>
        </div>
      )}

      {/* Visible counterpart of the persistent live region above;
          aria-hidden so the status is not announced twice. */}
      <p className="ocr-note">{processing&&processingStatusText&&<strong aria-hidden="true">{processingStatusText} </strong>}{reportT("privacy")}</p>
      <details className="ocr-privacy-details"><summary>{t("ocr.title")}</summary><p className="ocr-note">{t("ocr.reassure")}</p></details>

      {ocrQueue.length > 0 && (
        <ul className="ocr-strip" aria-label="Selected photos">
          {ocrQueue.map((item) => {
            const canRetry =
              !processing &&
              item.errorCode !== "ocr_unavailable" &&
              item.errorCode !== "too_small" &&
              (item.status === "error" || item.status === "idle" || (item.status === "rejected" && item.kind === "pdf"));
            return (
              <li key={item.id} className="ocr-thumb">
                <span className="ocr-thumb__imgwrap">
                  {/* eslint-disable-next-line @next/next/no-img-element -- blob: object URLs from local files can't go through next/image */}
                  {item.previewUrl && <img src={item.previewUrl} alt={item.name} />}
                  {!item.previewUrl && <span className="ocr-thumb__pdf" aria-hidden="true">PDF</span>}
                  <button
                    type="button"
                    className="ocr-thumb__remove"
                    onClick={() => removeOcrItem(item.id)}
                    disabled={processing}
                    aria-label={t("ocr.removePhoto", { name: item.name })}
                  >
                    ×
                  </button>
                </span>
                <span className="ocr-thumb__name" title={item.name}>{item.name}</span>
                <span className={`ocr-status ocr-status--${item.status}`}>
                  {(item.status === "uploading" || item.status === "reading") && <span className="spinner" aria-hidden="true" />}
                  {item.status === "done" && <span aria-hidden="true">✓ </span>}
                  {(item.status === "error" || item.status === "rejected") && <span aria-hidden="true">✕ </span>}
                  {t(`ocr.status.${item.status}`)}
                </span>
                {item.message && <span className="ocr-thumb__message">{item.message}</span>}
                {canRetry && (
                  <button
                    type="button"
                    className="ocr-thumb__retry"
                    onClick={() => retryItem(item.id)}
                    aria-label={t("ocr.retryAria", { name: item.name })}
                  >
                    {t("ocr.retry")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {draftError && <p className="field__hint field__hint--error" role="alert">{draftError}</p>}

      {ocrDrafts.length > 0 && (
        <div className="ocr-drafts" aria-label={t("ocr.drafts.label")}>
          {ocrDrafts.map((d) => {
            const draftTitle =
              d.results.every((r) => r.testId)
                ? deriveReportTitleForTests(d.results.map((r) => r.testId))
                : deriveReportTitle(d.results.map((r) => ({ testName: byId(r.testId)?.name ?? r.testName })));
            const hasNonStandard = d.results.some((r) => isNonStandardTest(r.testId, r.testName));
            return (
              <article key={d.id} className="draft-card">
                <div className="draft-card__head">
                  <h3 className="draft-card__title">{t("ocr.draft.review")}</h3>
                  <span className={`draft-card__badge${d.edited ? " draft-card__badge--edited" : ""}`}>
                    {d.edited ? t("ocr.draft.edited") : t("ocr.draft.new")}
                  </span>
                </div>

                <p className="form-title-preview">
                  {t("form.willSave")} <strong>{draftTitle}</strong>
                </p>

                {hasNonStandard && (
                  <p className="test-nonstandard-banner" role="status">{t("nonstandard.banner")}</p>
                )}

                {d.source && <p className="ocr-note">{t("ocr.draft.deviceHint")}</p>}

                <div className="draft-grid">
                  <div>
                    <label className="auth-card__label" htmlFor={`draft-date-${d.id}`}>{t("ocr.draft.dateLabel")}</label>
                    <input
                      id={`draft-date-${d.id}`}
                      className="cell-input"
                      type="date"
                      max={dateIso(0)}
                      value={d.reportDate}
                      onChange={(e) => updateDraft(d.id, { reportDate: e.target.value })}
                    />
                  </div>
                  {(d.source || d.measurementTime !== undefined) && <div>
                    <label className="auth-card__label" htmlFor={`draft-time-${d.id}`}>{t("ocr.draft.timeLabel")}</label>
                    <input
                      id={`draft-time-${d.id}`}
                      className="cell-input"
                      type="time"
                      value={d.measurementTime ?? ""}
                      onChange={(e) => updateDraft(d.id, { measurementTime: e.target.value })}
                    />
                  </div>}
                  <div>
                    <label className="auth-card__label" htmlFor={`draft-lab-${d.id}`}>{t("ocr.draft.labLabel")}</label>
                    <input
                      id={`draft-lab-${d.id}`}
                      className="cell-input"
                      maxLength={120}
                      placeholder={reportT("labPlaceholder")}
                      value={d.labName ?? ""}
                      onChange={(e) => updateDraft(d.id, { labName: e.target.value })}
                    />
                  </div>
                </div>

                <div className="draft-results-wrap">
                  <table className="draft-results">
                    <caption className="visually-hidden">{t("ocr.draft.resultsCaption")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("ocr.draft.head.test")}</th>
                        <th scope="col">{t("ocr.draft.head.value")}</th>
                        <th scope="col">{t("ocr.draft.head.unit")}</th>
                        <th scope="col">{t("ocr.draft.head.range")}</th>
                        <th scope="col" className="visually-hidden">{t("ocr.draft.head.remove")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.results.map((r, i) => {
                        const sanity = r.testId && r.value.trim() && isSanityWarning(r.testId, r.value, r.unit);
                        const nonStandard = isNonStandardTest(r.testId, r.testName);
                        return (
                          <tr key={`${r.testId}-${i}`}>
                            <th scope="row" data-label={t("ocr.draft.head.test")}>
                              <TestSelect
                                value={r.testId}
                                seedQuery={r.testName}
                                placeholder={t("form.pickTest")}
                                noMatchText={t("form.testNoMatch", { query: r.testName.trim() })}
                                invalid={nonStandard}
                                onQueryChange={(q) => updateDraftResult(d.id, i, { testName: q })}
                                onChange={(t2) => onPickTest(d.id, i, t2)}
                              />
                              {nonStandard && <p className="test-nonstandard-note" role="status">{t("nonstandard.note")}</p>}
                              {sanity && <p className="result-row__hint" role="status">{t("error.sanity", { test: r.testName })}</p>}
                            </th>
                            <td data-label={t("ocr.draft.head.value")}>
                              <input
                                className="cell-input"
                                aria-label={t("form.valueAria", { test: r.testName || "this test" })}
                                maxLength={120}
                                value={r.value}
                                onChange={(e) => updateDraftResult(d.id, i, { value: e.target.value })}
                              />
                            </td>
                            <td data-label={t("ocr.draft.head.unit")}>
                              <input
                                className="cell-input"
                                aria-label={t("form.unitAria", { test: r.testName || "this test" })}
                                maxLength={40}
                                value={r.unit ?? ""}
                                onChange={(e) => updateDraftResult(d.id, i, { unit: e.target.value })}
                              />
                            </td>
                            <td data-label={t("ocr.draft.head.range")}>
                              <input
                                className="cell-input"
                                aria-label={t("form.rangeAria", { test: r.testName || "this test" })}
                                maxLength={120}
                                value={r.referenceRange ?? ""}
                                onChange={(e) => updateDraftResult(d.id, i, { referenceRange: e.target.value })}
                              />
                            </td>
                            <td className="draft-results__remove-cell">
                              <button
                                type="button"
                                className="draft-results__remove"
                                disabled={d.results.length <= 1}
                                onClick={() => removeDraftResult(d.id, i)}
                                aria-label={t("ocr.draft.removeResult", { index: i + 1 })}
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {d.source && <button className="button" type="button" onClick={() => addDraftResult(d.id)} disabled={d.results.length >= 30 || savingDraftId === d.id}>{t("form.addRow")}</button>}

                <div className="draft-card__actions">
                  <button
                    className="button button--primary"
                    type="button"
                    onClick={() => void saveDraft(d.id)}
                    disabled={savingDraftId === d.id}
                  >
                    {savingDraftId === d.id ? t("form.saving") : t("ocr.draft.save")}
                  </button>
                  <button className="button" type="button" onClick={() => onDiscardDraft(d.id)} disabled={savingDraftId === d.id}>
                    {t("ocr.draft.discard")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      </div>}
      {pendingDraft && pendingParts && (
        <NonStandardTestsDialog
          names={pendingParts.nonStandard.map((r) => r.testName.trim())}
          canSkip={pendingParts.standard.length > 0}
          busy={savingDraftId === pendingDraft.id}
          onAddAnyway={() => resolveNonStandard(true)}
          onSkip={() => resolveNonStandard(false)}
          onCancel={() => setPendingNonStandardId(null)}
        />
      )}
    </section>
  );
}
