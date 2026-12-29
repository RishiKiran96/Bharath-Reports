"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ApiClient,
  ApiClientError,
  type Person,
  type Report,
} from "@/lib/api/client";
import { AddReportForm, type ReportPayload } from "@/components/self-hosted/AddReportForm";
import { OcrCard, type OcrDraft } from "@/components/self-hosted/OcrCard";
import { ReportsTable } from "@/components/self-hosted/ReportsTable";
import { FamilyCard } from "@/components/self-hosted/FamilyCard";
import { PlanCard } from "@/components/self-hosted/PlanCard";
import CareCenter from "@/components/self-hosted/CareCenter";
import ChangeBriefing from "@/components/self-hosted/ChangeBriefing";
import TestHistoryPanel from "@/components/self-hosted/TestHistoryPanel";
import { buildTestHistories, changeBriefing, flagOf, parseRange, parseValue } from "@/components/self-hosted/report-insights";
import { shareReportCard, openReportBook } from "@/components/self-hosted/report-output";
import { dateIso, dateVariants, deriveReportTitle } from "@/components/self-hosted/format";
import { byId, conditionSynonymsFor, deriveReportTitleForTests } from "@/lib/data/tests-catalog";
import { careOnlySummary } from "@/lib/data/dashboard";
import { setLanguage, type AppLang } from "@/lib/preferences/language";
import { useLanguage } from "@/lib/preferences/use-language";
import { t } from "@/lib/i18n/strings";
import { planText } from "@/lib/i18n/plans";
import { reportT } from "@/lib/i18n/reports";
import { Feedback } from "@/components/self-hosted/Feedback";
import { ProductTour } from "@/components/self-hosted/ProductTour";
import { Modal } from "@/components/self-hosted/Modal";

type LoadState = "loading" | "ready" | "error";
type Lang = AppLang;
type Tab = "all" | "family" | "diabetes" | "hypertension" | "plan";

const LANG_LABELS: Record<Lang, string> = {
  en: "EN",
  te: "తెలుగు",
  kn: "ಕನ್ನಡ",
};

const TAB_KEYS: Tab[] = ["all", "family", "diabetes", "hypertension", "plan"];

// WAVE-10 report insights. Gated here so pricing can switch them to the
// entitlements system in one place — until then they are ON for founder testing.
const INSIGHTS_PREMIUM = true;

const TAB_LABEL_KEYS: Record<Tab, string> = {
  all: "records.tabs.allReports",
  family: "records.tabs.familyCare",
  diabetes: "records.tabs.diabetes",
  hypertension: "records.tabs.hypertension",
  plan: "plan",
};

export default function RecordsPage() {
  const router = useRouter();
  const client = useMemo(() => new ApiClient(), []);

  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [self, setSelf] = useState<Person | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [people,setPeople]=useState<Person[]>([]);
  const [selectedPersonId,setSelectedPersonId]=useState("");
  const [personBusy,setPersonBusy]=useState(false);
  const activePerson=people.find(p=>p.id===selectedPersonId)??self;
  const [confirmDelete,setConfirmDelete]=useState<Report|null>(null);
  const [transfer,setTransfer]=useState<Report|null>(null);
  const [transferTarget,setTransferTarget]=useState("");
  const [transferBusy,setTransferBusy]=useState(false);
  const [transferError,setTransferError]=useState("");
  const [notice,setNotice]=useState("");
  const today = useMemo(() => dateIso(0), []);

  // Greeting language. Persisted via lib/preferences/language (the ONLY
  // browser persistence in the app — never health/report data). Loaded on mount.
  const { lang, ready: languageReady } = useLanguage();
  const greetingWord = t("records.greeting.word");

  // Tabs + share code (in-memory only; nothing persisted).
  const [tab, setTab] = useState<Tab>("all");
  const [memberCode, setMemberCode] = useState<string | null>(null);

  // Profile form
  const [displayName, setDisplayName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileSaved, setProfileSaved] = useState(false);

  // Reports area
  const [showReportForm, setShowReportForm] = useState(false);
  const [editingReport, setEditingReport] = useState<Report | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reportSaved, setReportSaved] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  // WAVE-10: test history modal, session-only pins (never persisted — test
  // names are health data), reveal-from-history support.
  const [testHistoryKey, setTestHistoryKey] = useState<{ key: string; name: string } | null>(null);
  const [pinnedTests, setPinnedTests] = useState<string[]>([]);
  const [revealReportId, setRevealReportId] = useState<string | null>(null);

  const acRef = useRef<AbortController | null>(null);
  const opsRef=useRef(new Set<AbortController>());
  const abortOps=useCallback(()=>{for(const ac of opsRef.current)ac.abort();opsRef.current.clear();},[]);
  const sessionEpoch = useRef(0);

  const beginOp = useCallback(() => {
    const ac = new AbortController();
    opsRef.current.add(ac);
    return ac;
  }, []);

  const hardResetState = useCallback(() => {
    // Clear ALL in-memory health/form state. Nothing is persisted anywhere.
    // (The add-report form and OCR card unmount with this reset, so their
    // local state — drafts, photo previews, queued files — is dropped too.)
    setSelf(null);
    setPeople([]);setSelectedPersonId("");setPersonBusy(false);setConfirmDelete(null);setTransfer(null);setTransferBusy(false);setNotice("");
    setReportBusy(false);setProfileBusy(false);setExportBusy(false);
    setReports([]);
    setLoadState("loading");
    setSessionExpired(false);
    setDisplayName("");
    setDateOfBirth("");
    setConsentAccepted(false);
    setProfileError("");
    setProfileSaved(false);
    setSearchQuery("");
    setReportError("");
    setReportSaved(false);
    setShowReportForm(false);
    setEditingReport(null);
    setExportError("");
    setDeletingId(null);
    setMemberCode(null);
    setTab("all");
    setTestHistoryKey(null);
    setPinnedTests([]);
    setRevealReportId(null);
  }, []);

  const sessionEnded = useCallback(() => {
    sessionEpoch.current += 1;
    acRef.current?.abort();
    abortOps();
    hardResetState();
    router.replace("/login?expired=1");
  }, [abortOps, hardResetState, router]);

  const logout = useCallback(async () => {
    // Client-side reset comes FIRST and is synchronous: bump the session epoch
    // so no in-flight read can ever resolve into mounted state, abort the read
    // controller and any active mutation/export op, then wipe all in-memory
    // PHI/OCR/form state BEFORE the network call. If the logout POST hangs,
    // sensitive state is already gone and OCR is already unmounted.
    sessionEpoch.current += 1;
    acRef.current?.abort();
    acRef.current = null;
    abortOps();

    hardResetState();
    // Timeout signal, distinct from any read/mutation controller, so a slow
    // reply can never be mistaken for fresh work — and a hung logout POST
    // cannot strand the user on the wiped screen forever.
    try {
      await client.logout(AbortSignal.timeout(10_000));
    } catch {
      // A persistent session may still be valid if the network call failed.
      // Suppress automatic sign-in on this login visit so the user can retry.
      router.replace("/login?logout=failed");
      return;
    }
    router.replace("/login");
  }, [abortOps, client, hardResetState, router]);

  const loadAll = useCallback(async () => {
    acRef.current?.abort();
    const ac = new AbortController();
    acRef.current = ac;
    const epoch = ++sessionEpoch.current;
    try {
      const { memberCode } = await client.getSession(ac.signal);
      if (ac.signal.aborted || epoch !== sessionEpoch.current) return;
      setMemberCode(memberCode ?? null);
      const { people } = await client.listPeople(ac.signal);
      if (ac.signal.aborted || epoch !== sessionEpoch.current) return;
      const me = people.find((p) => p.relationship === "self") ?? null;
      setSelf(me);
      setPeople(people);setSelectedPersonId(me?.id??"");
      if (me) {
        const { reports: reps } = await client.listReports(me.id, ac.signal);
        if (ac.signal.aborted || epoch !== sessionEpoch.current) return;
        setReports(reps);
      } else {
        setReports([]);
      }
      setLoadState("ready");
    } catch (e) {
      if (ac.signal.aborted || epoch !== sessionEpoch.current) return;
      if (e instanceof ApiClientError && e.status === 401) {
        hardResetState();
        setSessionExpired(true);
        router.replace("/login?expired=1");
        return;
      }
      setLoadState("error");
    }
  }, [client, hardResetState, router]);

  useEffect(() => {
    void (async () => {
      await loadAll();
    })();
    return () => {
      acRef.current?.abort();
      abortOps();
    };
  }, [loadAll, abortOps]);

  // bfcache / page lifecycle: kill in-flight work when the page is hidden;
  // if the browser restores us from bfcache, wipe PHI state and revalidate.
  useEffect(() => {
    const onPageHide = () => {
      acRef.current?.abort();
      abortOps();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        hardResetState();
        void loadAll();
      }
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [hardResetState, loadAll, abortOps]);

  async function submitProfile(event: FormEvent) {
    event.preventDefault();
    setProfileError("");
    setProfileSaved(false);
    const ac = beginOp();
    setProfileBusy(true);
    try {
      const { person } = await client.createSelfProfile({
        displayName: displayName.trim(),
        ...(dateOfBirth ? { dateOfBirth } : {}),
        consent: { accepted: true, version: "pilot-v1" },
      }, ac.signal);
      if (ac.signal.aborted) return;
      setSelf(person);
      setPeople([person]);setSelectedPersonId(person.id);
      setTab("all");
      setProfileSaved(true);
      setShowReportForm(false);
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 401) {
        hardResetState();
        setSessionExpired(true);
        router.replace("/login?expired=1");
      } else if (e instanceof ApiClientError && e.status === 409) {
        setProfileError(t("records.profile.error.exists"));
      } else if (e instanceof ApiClientError) {
        setProfileError(t("records.profile.error.generic"));
      } else {
        setProfileError(t("error.serviceUnavailable"));
      }
    } finally {
      opsRef.current.delete(ac);
      if (!ac.signal.aborted) setProfileBusy(false);
    }
  }

  function openEdit(report: Report) {
    if(reportBusy || deletingId || transferBusy)return;
    setTab("all");
    setEditingReport(report);
    setReportError("");
    setReportSaved(false);
    setShowReportForm(true);
  }

  function closeReportForm() {
    if(reportBusy)return;
    setShowReportForm(false);
    setEditingReport(null);
  }

  async function submitReport(payload: ReportPayload) {
    if (!activePerson || reportBusy) return;
    setReportError("");
    setReportSaved(false);
    // Standard results carry a catalog testId; non-standard results the user
    // chose to add anyway arrive with none and are saved exactly as written.
    if (payload.results.length === 0 || payload.results.some((r) => !r.testName.trim() || (r.testId !== "" && !byId(r.testId)))) {
      setReportError(t("error.pickTests"));
      return;
    }
    const ac = beginOp();
    setReportBusy(true);
    try {
      // Title is derived (panel-aware) from the picked tests — never typed.
      // Reports containing a non-standard test are titled from the names.
      const title = payload.title || (editingReport || payload.results.some((r) => !r.testId || !byId(r.testId)) ? deriveReportTitle(payload.results) : deriveReportTitleForTests(payload.results.map((r) => r.testId)));
      const input = {
        title,
        reportDate: payload.reportDate,
        ...(payload.labName ? { labName: payload.labName } : {}),
        ...(payload.notes ? { notes: payload.notes } : {}),
        results: payload.results.map((r) => {
          const canonical = byId(r.testId);
          return {
            testName: editingReport ? r.testName : canonical?.name ?? r.testName,
            value: r.value,
            ...(r.unit ? { unit: r.unit } : {}),
            // Added-anyway (non-standard) tests get "-" when no range was given.
            ...(r.referenceRange?.trim() ? { referenceRange: r.referenceRange.trim() } : canonical ? {} : { referenceRange: "-" }),
          };
        }),
      };
      if (editingReport) {
        // Contract v1.1: full replace via PUT; server returns the new report.
        const { report } = await client.putReport(activePerson.id, editingReport.id, input, ac.signal);
        if (ac.signal.aborted) return;
        setReports((prev) => prev.map((r) => (r.id === report.id ? report : r)));
      } else {
        const { report } = await client.createReport(activePerson.id, input, ac.signal);
        if (ac.signal.aborted) return;
        setReports((prev) => [report, ...prev]);
      }
      setReportSaved(true);
      setShowReportForm(false);
      setEditingReport(null);
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 401) {
        hardResetState();
        setSessionExpired(true);
        router.replace("/login?expired=1");
      } else if (e instanceof ApiClientError) {
        setReportError(t("records.reports.saveError"));
      } else {
        setReportError(t("error.serviceUnavailable"));
      }
    } finally {
      opsRef.current.delete(ac);
      if (!ac.signal.aborted) setReportBusy(false);
    }
  }

  // Save a report reviewed from an OCR draft (Task E). Throws on failure so
  // OcrCard keeps the draft and surfaces a friendly message.
  async function saveOcrDraft(draft: OcrDraft) {
    if (!activePerson) throw new Error(t("error.sessionExpired.generic"));
    // Standard results carry a catalog testId; non-standard results the user
    // chose to add anyway arrive with none and are saved exactly as written.
    if (draft.results.length === 0 || draft.results.some((r) => !r.testName.trim() || (r.testId !== "" && !byId(r.testId)))) {
      throw new Error(t("error.pickTests"));
    }
    // Panel-aware title derives from canonical test names when every result
    // is standard; otherwise it is derived from the written test names.
    const title = draft.results.every((r) => r.testId && byId(r.testId))
      ? deriveReportTitleForTests(draft.results.map((r) => r.testId))
      : deriveReportTitle(draft.results.map((r) => ({ testName: byId(r.testId)?.name ?? r.testName })));
    if(reportBusy||deletingId||transferBusy)throw new Error(t("form.saving"));
    setReportBusy(true);
    const ac = beginOp();
    try {
      const { report } = await client.createReport(activePerson.id, {
        title,
        reportDate: draft.reportDate,
        ...(draft.measurementTime?.trim() ? { measurementTime: draft.measurementTime.trim() } : {}),
        ...(draft.labName?.trim() ? { labName: draft.labName.trim() } : {}),
        results: draft.results.map((r) => {
          const canonical = byId(r.testId);
          return {
            testName: canonical?.name ?? r.testName,
            value: r.value,
            ...(r.unit?.trim() ? { unit: r.unit.trim() } : {}),
            // Added-anyway (non-standard) tests get "-" when no range was read.
            ...(r.referenceRange?.trim() ? { referenceRange: r.referenceRange.trim() } : canonical ? {} : { referenceRange: "-" }),
          };
        }),
      }, ac.signal);
      if (ac.signal.aborted) return;
      setReports((prev) => [report, ...prev]);
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 401) {
        hardResetState();
        setSessionExpired(true);
        router.replace("/login?expired=1");
      }
      throw e;
    } finally { opsRef.current.delete(ac);if(!ac.signal.aborted)setReportBusy(false); }
  }

  async function saveCare(input: Parameters<ApiClient["createReport"]>[1]) {
    if (!activePerson) throw new Error(t("error.sessionExpired.generic"));
    if(reportBusy||deletingId||transferBusy)throw new Error(t("form.saving"));
    setReportBusy(true);
    const ac = beginOp();
    try {
      const { report } = await client.createReport(activePerson.id, input, ac.signal);
      if (ac.signal.aborted) throw new DOMException("Canceled", "AbortError");
      setReports((previous) => [report, ...previous]);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) sessionEnded();
      throw error;
    } finally { opsRef.current.delete(ac);if(!ac.signal.aborted)setReportBusy(false); }
  }

  /** Delete a whole report from a care reading (single-result reports). Throws on failure so CareCenter can surface it. */
  async function deleteCareReport(reportId: string) {
    if (!activePerson) throw new Error(t("error.sessionExpired.generic"));
    const ac = beginOp();
    try {
      await client.deleteReport(activePerson.id, reportId, ac.signal);
      if (ac.signal.aborted) throw new DOMException("Canceled", "AbortError");
      setReports((prev) => prev.filter((r) => r.id !== reportId));
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) sessionEnded();
      throw error;
    } finally { opsRef.current.delete(ac); }
  }

  async function removeReport(reportId: string) {
    if (!activePerson || deletingId) return;
    setDeletingId(reportId);
    setReportError("");
    const ac = beginOp();
    try {
      await client.deleteReport(activePerson.id, reportId, ac.signal);
      if (ac.signal.aborted) return;
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      setConfirmDelete(null);
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 401) {
        hardResetState();
        setSessionExpired(true);
        router.replace("/login?expired=1");
      } else {
        setReportError(t("records.reports.deleteError"));
      }
    } finally {
      opsRef.current.delete(ac);
      if (!ac.signal.aborted) setDeletingId(null);
    }
  }

  async function refreshPeople() {
    const ac=beginOp();try{const {people:list}=await client.listPeople(ac.signal);if(!ac.signal.aborted)setPeople(list);}catch(e){if(e instanceof ApiClientError&&e.status===401)sessionEnded();throw e;}finally{opsRef.current.delete(ac);}
  }
  async function selectPerson(personId:string) {
    if(reportBusy||transferBusy||deletingId||personBusy)return;
    const prevPersonId = selectedPersonId;
    acRef.current?.abort();const ac=new AbortController();acRef.current=ac;
    setPersonBusy(true);setSelectedPersonId(personId);setReports([]);setSearchQuery("");setShowReportForm(false);setEditingReport(null);setReportError("");setReportSaved(false);setNotice("");setPinnedTests([]);setTestHistoryKey(null);setRevealReportId(null);
    try{const result=await client.listReports(personId,ac.signal);if(!ac.signal.aborted)setReports(result.reports);}catch(e){
      if(ac.signal.aborted)return;
      if(e instanceof ApiClientError&&e.status===401)sessionEnded();
      else {
        setReportError(t("records.error.title"));
        // Roll back to the previous person (and reload their reports) so a
        // failed switch cannot strand the user on an empty, unretryable list.
        if(prevPersonId&&prevPersonId!==personId){
          setSelectedPersonId(prevPersonId);
          try{const prevResult=await client.listReports(prevPersonId,ac.signal);if(!ac.signal.aborted){setReports(prevResult.reports);setReportError("");}}catch{/* keep the error banner; selection is rolled back */}
        }
      }
    }finally{if(!ac.signal.aborted)setPersonBusy(false);}
  }
  async function updateCare(reportId:string,input:Parameters<ApiClient["putReport"]>[2]) {
    if(!activePerson)throw new Error(t("error.sessionExpired.generic"));if(reportBusy||deletingId||transferBusy)throw new Error(t("form.saving"));setReportBusy(true);const ac=beginOp();
    try{const {report}=await client.putReport(activePerson.id,reportId,input,ac.signal);if(ac.signal.aborted)throw new DOMException("Canceled","AbortError");setReports(prev=>prev.map(r=>r.id===report.id?report:r));}catch(e){if(e instanceof ApiClientError&&e.status===401)sessionEnded();throw e;}finally{opsRef.current.delete(ac);if(!ac.signal.aborted)setReportBusy(false);}
  }
  async function moveReport() {
    if(!activePerson||!transfer||!transferTarget||transferBusy)return;const ac=beginOp();setTransferBusy(true);setTransferError("");
    try{await client.transferReport(activePerson.id,transfer.id,transferTarget,ac.signal);if(ac.signal.aborted)return;setReports(prev=>prev.filter(r=>r.id!==transfer.id));setNotice(reportT("moved",{name:people.find(p=>p.id===transferTarget)?.displayName??""}));setTransfer(null);}catch(e){if(ac.signal.aborted)return;if(e instanceof ApiClientError&&e.status===401)sessionEnded();else setTransferError(reportT("transferError"));}finally{opsRef.current.delete(ac);if(!ac.signal.aborted)setTransferBusy(false);}
  }
  async function downloadExport() {
    setExportError("");
    const ac = beginOp();
    setExportBusy(true);
    try {
      const payload = await client.exportAll(ac.signal);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bharath-reports-export-${payload.exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 401) { sessionEnded(); return; }
      setExportError(
        e instanceof ApiClientError && e.code === "export_too_large"
          ? t("records.exportError.tooLarge")
          : t("records.exportError.generic"),
      );
    } finally {
      opsRef.current.delete(ac);
      if (!ac.signal.aborted) setExportBusy(false);
    }
  }

  // WAVE-10 memos: test-centric histories + latest-vs-previous briefing.
  const testHistories = useMemo(() => buildTestHistories(reports), [reports]);
  const briefing = useMemo(() => (INSIGHTS_PREMIUM ? changeBriefing(reports) : null), [reports]);
  const savedReadings = useMemo(() => careOnlySummary(reports), [reports]);
  const firstReport = !personBusy && reports.length === 0;

  function openTestHistory(key: string, name: string) {
    setTestHistoryKey({ key, name });
  }
  function openReportFromHistory(reportId: string) {
    setTestHistoryKey(null);
    setTab("all");
    setSearchQuery("");
    setRevealReportId(reportId);
  }
  function togglePin(key: string) {
    // Newest pin first; at the cap the oldest pin is dropped (never silently
    // discard the pin the user just tapped).
    setPinnedTests((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev].slice(0, 8)));
  }
  async function makeCard(report: Report) {
    if (!activePerson) return;
    const ok = await shareReportCard(report, activePerson.displayName);
    setNotice(reportT(ok ? "cardNote" : "cardFail"));
  }
  function makeBook() {
    if (activePerson && reports.length > 0) {
      const ok = openReportBook(reports, activePerson.displayName);
      if (!ok) setNotice(reportT("cardFail"));
    }
  }

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reports;
    const synonyms = conditionSynonymsFor(q);
    return reports.filter((r) => {
      // Title / lab / notes
      if (r.title.toLowerCase().includes(q)) return true;
      if ((r.labName ?? "").toLowerCase().includes(q)) return true;
      if ((r.notes ?? "").toLowerCase().includes(q)) return true;
      // Report date, in every normalized form a user might type
      if (dateVariants(r.reportDate).some((v) => v.includes(q))) return true;
      // Result test names + values
      if (r.results.some((res) => res.testName.toLowerCase().includes(q) || res.value.toLowerCase().includes(q))) return true;
      // Condition → test synonyms (e.g. "diabetes" matches glucose/HbA1c)
      if (synonyms.length > 0 && r.results.some((res) => synonyms.some((s) => res.testName.toLowerCase().includes(s)))) {
        return true;
      }
      return false;
    });
  }, [reports, searchQuery]);

  if (loadState === "loading" || !languageReady) {
    return (
      <main className="app-page">
        <div className="shell app-shell"><p className="app-status" role="status">{languageReady ? t("records.loading") : "Bharath Reports…"}</p></div>
      </main>
    );
  }

  if (loadState === "error") {
    return (
      <main className="app-page">
        <div className="shell app-shell">
          <div className="app-card">
            <p role="alert">{t("records.error.title")}</p>
            <button className="button button--primary" type="button" onClick={loadAll}>{t("records.error.tryAgain")}</button>
          </div>
        </div>
      </main>
    );
  }

  const editInitial = editingReport
    ? {
        title: editingReport.title,
        reportDate: editingReport.reportDate,
        labName: editingReport.labName,
        notes: editingReport.notes,
        results: editingReport.results,
      }
    : undefined;

  return (
    <main className="app-page">
      <header className="nav-edge app-nav">
        {self ? (
          <div className="app-greet">
            <button
              type="button"
              className="app-greet__welcome"
              title={t("records.tabs.allReports")}
              aria-label={`${greetingWord}, ${self.displayName}. ${t("records.tabs.allReports")}`}
              onClick={() => { setTab("all"); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            >{greetingWord}, {self.displayName}!</button>
          </div>
        ) : (
          <span className="brand app-brand-text">Bharath Reports</span>
        )}
        {self && (            <nav className="app-tabs" role="tablist" aria-label={t("records.tabs.label")}>
              {TAB_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  id={`tab-${key}`}
                  aria-selected={tab === key}
                  aria-controls={tab === key ? `panel-${key}` : undefined}
                  tabIndex={tab === key ? 0 : -1}
                  className={`app-tabs__tab${tab === key ? " is-active" : ""}`}
                  onClick={() => setTab(key)}
                  onKeyDown={(event) => {
                    const index = TAB_KEYS.indexOf(key);
                    const next = event.key === "ArrowRight" ? (index + 1) % TAB_KEYS.length
                      : event.key === "ArrowLeft" ? (index + TAB_KEYS.length - 1) % TAB_KEYS.length
                      : event.key === "Home" ? 0 : event.key === "End" ? TAB_KEYS.length - 1 : -1;
                    if (next < 0) return;
                    event.preventDefault();
                    setTab(TAB_KEYS[next]);
                    document.getElementById(`tab-${TAB_KEYS[next]}`)?.focus();
                  }}
                >
                  {key === "plan" ? planText("tab") : t(TAB_LABEL_KEYS[key])}
                </button>
              ))}
            </nav>)}
        <div className="nav-edge__actions">
          {self && <ProductTour onVisit={setTab} activeTab={tab} onSessionExpired={sessionEnded} />}
          <div className="lang-toggle" role="group" aria-label={t("records.langToggle.label")}>
            {(Object.keys(LANG_LABELS) as Lang[]).map((l) => (
              <button
                key={l}
                type="button"
                className={`lang-toggle__btn${lang === l ? " is-active" : ""}`}
                aria-pressed={lang === l}
                onClick={() => setLanguage(l)}
              >
                {LANG_LABELS[l]}
              </button>
            ))}
          </div>
          <button className="nav-edge__cta" type="button" onClick={downloadExport} disabled={exportBusy}>
            {exportBusy ? t("records.export.preparing") : t("records.export")}
          </button>
          <button className="nav-edge__cta" type="button" onClick={logout}>{t("records.signOut")}</button>
        </div>
      </header>

      <div className="shell app-shell">
        {exportError && <p className="field__hint field__hint--error" role="alert">{exportError}</p>}
        {sessionExpired && <p className="app-status" role="status">{t("records.sessionExpired")}</p>}

        {!self ? (
          <section className="app-card" aria-labelledby="profile-heading">
            <h1 id="profile-heading" className="app-card__title">{t("records.profile.title")}</h1>
            <p className="app-card__sub">{t("records.profile.subtitle")}</p>
            <form onSubmit={submitProfile} noValidate>
              <label className="auth-card__label" htmlFor="displayName">{t("records.profile.nameLabel")}</label>
              <div className="field">
                <input
                  id="displayName"
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>

              <label className="auth-card__label" htmlFor="dob">{t("records.profile.dobLabel")}</label>
              <div className="field">
                <input id="dob" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} max={today} />
              </div>

              <label className="app-consent" htmlFor="consent">
                <input
                  id="consent"
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  required
                />
                <span>
                  {t("records.profile.consent")}
                </span>
              </label>

              {profileError && <p className="field__hint field__hint--error" role="alert">{profileError}</p>}
              {profileSaved && <p className="field__hint" role="status">{t("records.profile.saved")}</p>}

              <button
                className="button button--primary button--full app-card__submit"
                type="submit"
                disabled={profileBusy || !displayName.trim() || !consentAccepted}
              >
                {profileBusy ? t("records.profile.saving") : t("records.profile.create")}
              </button>
            </form>
          </section>
        ) : (
          <>


            <div className="person-toolbar"><label htmlFor="active-person">{reportT("person")}</label><select id="active-person" value={activePerson?.id??""} disabled={personBusy||reportBusy||transferBusy||!!deletingId} onChange={e=>void selectPerson(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{p.displayName}{p.relationship==="self"?" · "+reportT("yourself"):""}</option>)}</select></div>
            <div role="tabpanel" id="panel-all" aria-labelledby="tab-all" hidden={tab!=="all"}>
              <section className={`app-card app-card--wide report-home${firstReport ? " report-home--empty" : ""}`} aria-labelledby="reports-heading">
                <div className="report-home__heading">
                  <h1 id="reports-heading" className="app-card__title">{t(firstReport ? "records.empty.title" : "records.reports.title")}</h1>
                  <p className="app-card__sub">{firstReport ? t("records.empty.captureHint") : reportT("subtitle")}</p>
                </div>
                <OcrCard key={activePerson?.id} firstReport={firstReport} onTypeReport={()=>{if(reportBusy)return;setEditingReport(null);setShowReportForm(true);setReportSaved(false);setReportError("");}} extract={async(imageBase64,mimeType,signal)=>{try{return await client.ocrExtract({imageBase64,mimeType},signal);}catch(e){if(e instanceof ApiClientError&&e.status===401)sessionEnded();throw e;}}} onSave={saveOcrDraft}/>
                {reportSaved&&<p className="field__hint" role="status">{t("records.reports.saved")}</p>}{notice&&<p className="field__hint" role="status">{notice}</p>}
                {reportError&&!showReportForm&&!confirmDelete&&<p className="field__hint field__hint--error" role="alert">{reportError}</p>}
                {!personBusy && savedReadings && (
                  <section className="report-care-shortcuts" aria-labelledby="saved-readings-heading">
                    <h2 id="saved-readings-heading" className="empty-state__title">{t("records.empty.careTitle")}</h2>
                    {savedReadings.diabetes && <button className="button button--primary button--full" type="button" onClick={() => setTab("diabetes")}>{t("records.empty.bloodSugar")}</button>}
                    {savedReadings.hypertension && <button className="button button--primary button--full" type="button" onClick={() => setTab("hypertension")}>{t("records.empty.bloodPressure")}</button>}
                  </section>
                )}
                {briefing&&<ChangeBriefing briefing={briefing} onTestOpen={openTestHistory}/>}
                {INSIGHTS_PREMIUM&&pinnedTests.length>0&&(
                  <div className="pinned-tests" role="group" aria-label={reportT("pinned")}>
                    <span className="pinned-tests__label">{reportT("pinned")}</span>
                    {pinnedTests.map((key)=>{const h=testHistories.get(key);if(!h)return null;const latest=h.entries[0];return (
                      <span key={key} className="pinned-tests__chip">
                        <button type="button" onClick={()=>openTestHistory(key,h.name)}>{h.name} <strong>{latest?latest.valueText:""}</strong>{latest?.flag&&latest.flag!=="normal"&&<em className={`chip-flag chip-flag--${latest.flag}`}>{reportT(latest.flag==="high"?"high":"low")}</em>}</button>
                        <button type="button" className="pinned-tests__remove" aria-label={reportT("unpin")} onClick={()=>togglePin(key)}>×</button>
                      </span>
                    );})}
                  </div>
                )}
                {reports.length>=100&&<p className="field__hint">{t("records.capHint")}</p>}
                {personBusy?<p role="status">{t("records.loading")}</p>:reports.length>0&&<ReportsTable reports={filteredReports} searchQuery={searchQuery} onSearchChange={setSearchQuery} deletingId={deletingId} busy={reportBusy||transferBusy||!!deletingId} onTestOpen={INSIGHTS_PREMIUM?openTestHistory:undefined} onCard={INSIGHTS_PREMIUM?(r)=>void makeCard(r):undefined} onBook={INSIGHTS_PREMIUM?makeBook:undefined} revealReportId={revealReportId} anyAbnormal={reports.some((r) => r.results.some((res) => { if (!res.referenceRange) return false; const f = flagOf(parseValue(res.value), parseRange(res.referenceRange)); return f === "high" || f === "low"; }))} onRevealToggle={(id) => { if (revealReportId === id) setRevealReportId(null); }} onDelete={id=>{setReportError("");setConfirmDelete(reports.find(r=>r.id===id)??null);}} onEdit={id=>{const r=reports.find(r=>r.id===id);if(r)openEdit(r);}} onTransfer={id=>{setTransfer(reports.find(r=>r.id===id)??null);setTransferTarget("");setTransferError("");}}/>}
                {showReportForm&&<Modal title={reportT(editingReport?"edit":"type")} onClose={closeReportForm} busy={reportBusy}>{reportError&&<p role="alert" className="field__hint--error">{reportError}</p>}<AddReportForm key={editingReport?.id??"new"} busy={reportBusy} onSubmit={submitReport} onCancel={closeReportForm} initial={editInitial}/></Modal>}
                {testHistoryKey&&testHistories.has(testHistoryKey.key)&&<Modal title={testHistoryKey.name} onClose={()=>setTestHistoryKey(null)}><TestHistoryPanel history={testHistories.get(testHistoryKey.key)!} onOpenReport={openReportFromHistory} pinned={pinnedTests.includes(testHistoryKey.key)} onTogglePin={()=>togglePin(testHistoryKey.key)}/></Modal>}
              </section>
            </div>
            {confirmDelete&&<Modal title={reportT("deleteTitle")} onClose={()=>{setConfirmDelete(null);setReportError("");}} busy={!!deletingId}><p>{reportT("deleteBody",{title:confirmDelete.title})}</p>{reportError&&<p role="alert">{reportError}</p>}<div className="form-actions"><button className="button" disabled={!!deletingId} onClick={()=>{setConfirmDelete(null);setReportError("");}}>{reportT("cancel")}</button><button className="button button--primary" disabled={!!deletingId} onClick={()=>void removeReport(confirmDelete.id)}>{deletingId?t("records.table.deleting"):reportT("delete")}</button></div></Modal>}
            {transfer&&<Modal title={reportT("transferTitle")} onClose={()=>setTransfer(null)} busy={transferBusy}><p>{reportT("transferBody",{title:transfer.title})}</p>{people.filter(p=>p.id!==activePerson?.id).length?<><label className="auth-card__label" htmlFor="transfer-target">{reportT("destination")}</label><div className="field"><select id="transfer-target" value={transferTarget} onChange={e=>setTransferTarget(e.target.value)} disabled={transferBusy}><option value="">—</option>{people.filter(p=>p.id!==activePerson?.id).map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}</select></div></>:<p>{reportT("noFamily")}</p>}{transferError&&<p role="alert">{transferError}</p>}<div className="form-actions"><button className="button" onClick={()=>setTransfer(null)} disabled={transferBusy}>{reportT("cancel")}</button><button className="button button--primary" disabled={!transferTarget||transferBusy} onClick={()=>void moveReport()}>{reportT(transferBusy?"moving":"move")}</button></div></Modal>}

            {tab === "family" && (
              <div role="tabpanel" id="panel-family" aria-labelledby="tab-family">
                <FamilyCard client={client} memberCode={memberCode} onSessionExpired={sessionEnded} onPeopleChanged={refreshPeople} onSelectPerson={id=>{setTab("all");void selectPerson(id);}} />
              </div>
            )}

            {tab === "diabetes" && (
              <div role="tabpanel" id="panel-diabetes" aria-labelledby="tab-diabetes">
                <CareCenter kind="diabetes" key={activePerson?.id} reports={reports} onSave={saveCare} onUpdate={updateCare} onDelete={deleteCareReport} />
              </div>
            )}
            {tab === "hypertension" && (
              <div role="tabpanel" id="panel-hypertension" aria-labelledby="tab-hypertension">
                <CareCenter kind="hypertension" key={activePerson?.id} reports={reports} onSave={saveCare} onUpdate={updateCare} onDelete={deleteCareReport} />
              </div>
            )}
            {tab === "plan" && <div role="tabpanel" id="panel-plan" aria-labelledby="tab-plan"><PlanCard client={client} onSessionExpired={sessionEnded} /></div>}
          </>
        )}
      </div>
      <Feedback key={self ? tab : "profile"} page={self ? tab : "profile"} />
    </main>
  );
}
