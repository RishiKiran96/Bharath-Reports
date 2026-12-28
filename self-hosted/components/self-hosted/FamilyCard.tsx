"use client";

// Family Care card (F9 bounded update, contract v1.1 + managed profiles).
// - Primary: managed profiles via listPeople + createPerson (backend-owned),
//   with name + relationship required, DOB + phone optional, consent checkbox.
// - Secondary: existing account-linking (listFamily/linkByCode/linkByPhone/
//   verifyFamilyLink/unlink) tucked under a <details> section. Linking an
//   account never shares health records and linked users are NOT managed
//   profiles. In-memory state only; no browser persistence, no tokens.

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiClient, ApiClientError, type FamilyMember } from "@/lib/api/client";
import { dateIso, formatDate } from "./format";
import { t } from "@/lib/i18n/strings";
import { planText } from "@/lib/i18n/plans";
import { familyT } from "@/lib/i18n/family";
import "./family.css";

export type FamilyCardProps = {
  client: ApiClient;
  memberCode: string | null;
  onSessionExpired: () => void;
  onPeopleChanged?: () => Promise<void> | void;
  onSelectPerson?: (personId: string) => void;
};

type ManagedRelationship =
  | "self" | "mother" | "father" | "spouse" | "son" | "daughter"
  | "brother" | "sister" | "grandparent" | "other";

type ManagedPerson = {
  id: string;
  displayName: string;
  dateOfBirth?: string | null;
  relationship?: ManagedRelationship | string | null;
  phone?: string | null;
};

type CreatePersonFn = (input: {
  displayName: string;
  dateOfBirth?: string;
  relationship: ManagedRelationship;
  phone?: string;
  consent: { accepted: true; version: "pilot-v1" };
}, signal?: AbortSignal) => Promise<unknown>;

const RELATIONSHIPS: ManagedRelationship[] = [
  "self", "mother", "father", "spouse", "son", "daughter",
  "brother", "sister", "grandparent", "other",
];

type NewFlow = "idle" | "phone" | "verify";

function digitsOf(v: string): string {
  return v.replace(/\D/g, "");
}

function relLabel(rel: ManagedPerson["relationship"]): string {
  if (typeof rel === "string" && (RELATIONSHIPS as string[]).includes(rel)) {
    return familyT(`family.rel.${rel}`);
  }
  return familyT("family.rel.other");
}

export function FamilyCard({ client, memberCode, onSessionExpired, onPeopleChanged, onSelectPerson }: FamilyCardProps) {
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [people, setPeople] = useState<ManagedPerson[]>([]);
  const [limit, setLimit] = useState(3);
  const [listError, setListError] = useState("");
  const [listBusy, setListBusy] = useState(true);

  // Managed-profile add form (accessible inline form, not a modal).
  const [addOpen, setAddOpen] = useState(false);
  const [pName, setPName] = useState("");
  const [pRel, setPRel] = useState<"" | ManagedRelationship>("");
  const [pDob, setPDob] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pConsent, setPConsent] = useState(false);
  const [pBusy, setPBusy] = useState(false);
  const [pError, setPError] = useState("");
  const [pOk, setPOk] = useState(false);

  const [addMode, setAddMode] = useState<"none" | "existing" | "new">("none");
  const [code, setCode] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [linkOk, setLinkOk] = useState(false);

  const [phoneEnabled, setPhoneEnabled] = useState(false);
  const [newFlow, setNewFlow] = useState<NewFlow>("idle");
  const [newPhone, setNewPhone] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newBusy, setNewBusy] = useState(false);

  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");

  const [removing, setRemoving] = useState<FamilyMember | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const removalConfirmedRef = useRef<HTMLButtonElement | null>(null);
  const controller = useRef<AbortController | null>(null);

  const loadAll = useCallback(async () => {
    setListBusy(true);
    setListError("");
    // Capture this load's signal: checking the mutable ref in catch lets a
    // superseded (aborted) load's rejection land after a remount succeeded.
    const signal = controller.current?.signal;
    // Independent loads: one failing endpoint must not discard the other's
    // data (or leave a stale/wrong limit applied).
    const [famRes, peopleRes] = await Promise.allSettled([
      client.listFamily(signal),
      client.listPeople(signal),
    ]);
    if (signal?.aborted) return;
    let failed = false;
    if (famRes.status === "fulfilled") {
      setMembers(famRes.value.members);
      setLimit(famRes.value.limit);
    } else failed = true;
    if (peopleRes.status === "fulfilled") {
      setPeople(peopleRes.value.people.filter(p=>p.relationship!=="self"));
    } else failed = true;
    const sessionGone = [famRes, peopleRes].some(
      (r) => r.status === "rejected" && r.reason instanceof ApiClientError && r.reason.status === 401,
    );
    if (sessionGone) { onSessionExpired(); return; }
    if (failed && !signal?.aborted) setListError(t("family.error.generic"));
    if (!signal?.aborted) setListBusy(false);
  }, [client, onSessionExpired]);

  useEffect(() => {
    const ac = new AbortController();
    controller.current = ac;
    void (async()=>{await loadAll();})();
    return () => ac.abort();
  }, [loadAll]);

  useEffect(() => {
    const ac = new AbortController();
    void client.authOptions(ac.signal).then(options => { if (!ac.signal.aborted) setPhoneEnabled(options.phone); }).catch(() => {});
    return () => ac.abort();
  }, [client]);

  useEffect(() => {
    if (removing) removalConfirmedRef.current?.focus();
  }, [removing]);

  useEffect(() => {
    if (copied !== "idle") {
      const id = setTimeout(() => setCopied("idle"), 1800);
      return () => clearTimeout(id);
    }
  }, [copied]);

  const usedTotal = people.length + members.length;

  function resetAddForm() {
    setPName(""); setPRel(""); setPDob(""); setPPhone("");
    setPConsent(false); setPBusy(false); setPError("");
  }

  async function saveManagedPerson(e?: React.FormEvent) {
    e?.preventDefault();
    setPError(""); setPOk(false);
    if (!pName.trim()) { setPError(familyT("family.form.nameRequired")); return; }
    if (!pRel) { setPError(familyT("family.form.relationshipRequired")); return; }
    if (!pConsent) { setPError(familyT("family.form.consentRequired")); return; }
    if (usedTotal >= limit) { setPError(planText("familyLimit", { limit })); return; }
    const createPerson = (client as unknown as { createPerson?: CreatePersonFn }).createPerson;
    if (typeof createPerson !== "function") {
      setPError(familyT("family.form.error"));
      return;
    }
    // Normalize + validate the optional phone exactly like the server schema
    // (^\+91[6-9]\d{9}$) so bad numbers fail inline, not with a generic error.
    let phone10 = digitsOf(pPhone);
    if (phone10.length === 12 && phone10.startsWith("91")) phone10 = phone10.slice(2);
    if (phone10.length === 11 && phone10.startsWith("0")) phone10 = phone10.slice(1);
    if (phone10 && !/^[6-9]\d{9}$/.test(phone10)) { setPError(familyT("family.form.phoneInvalid")); return; }
    if (pDob && (pDob > dateIso(0) || !/^\d{4}-\d{2}-\d{2}$/.test(pDob))) { setPError(familyT("family.form.dobInvalid")); return; }
    setPBusy(true);
    const signal = controller.current?.signal;
    try {
      await createPerson.call(client, {
        displayName: pName.trim(),
        ...(pDob ? { dateOfBirth: pDob } : {}),
        relationship: pRel,
        ...(phone10 ? { phone: `+91${phone10}` } : {}),
        consent: { accepted: true, version: "pilot-v1" },
      }, signal);
      if (signal?.aborted) return;
      setPOk(true);
      resetAddForm();
      setAddOpen(false);
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      if (err instanceof ApiClientError && err.status === 401) { onSessionExpired(); return; }
      if (err instanceof ApiClientError && err.status === 429) setPError(planText("familyLimit", { limit }));
      else setPError(familyT("family.form.error"));
      setPBusy(false);
      return;
    }
    // Reloads after a successful create: a refresh failure must surface as a
    // list error (with retry), never swallow behind the closed form.
    await loadAll();
    try { await onPeopleChanged?.(); } catch { if (!signal?.aborted) setListError(t("family.error.generic")); }
    setPBusy(false);
  }

  async function addExisting() {
    setLinkError("");
    setLinkOk(false);
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    if (!/^[0-9A-Z]{8}$/.test(trimmed)) { setLinkError(t("family.error.unknownCode")); return; }
    setLinkBusy(true);
    const signal = controller.current?.signal;
    try {
      await client.linkByCode(trimmed, signal);
      if (signal?.aborted) return;
      setCode("");
      setAddMode("none");
      setLinkOk(true);
      await loadAll();
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      if (e instanceof ApiClientError) {
        if (e.status === 401) { onSessionExpired(); return; }
        if (e.status === 404) setLinkError(t("family.error.unknownCode"));
        else if (e.status === 409) setLinkError(t("family.error.duplicate"));
        else if (e.status === 429) setLinkError(planText("familyLimit", { limit }));
        else setLinkError(t("family.error.generic"));
      } else {
        setLinkError(t("family.error.generic"));
      }
    } finally {
      setLinkBusy(false);
    }
  }

  async function sendNewMemberCode() {
    setLinkError("");
    let phone10 = digitsOf(newPhone);
    if (phone10.length === 12 && phone10.startsWith("91")) phone10 = phone10.slice(2);
    if (phone10.length === 11 && phone10.startsWith("0")) phone10 = phone10.slice(1);
    if (!/^[6-9]\d{9}$/.test(phone10)) { setLinkError(familyT("family.form.phoneInvalid")); return; }
    setNewBusy(true);
    const signal = controller.current?.signal;
    try {
      const res = await client.linkByPhone(`+91${phone10}`, signal);
      if (signal?.aborted) return;
      setChallengeId(res.challengeId);
      setNewFlow("verify");
      setNewCode("");
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      if (e instanceof ApiClientError && e.status === 401) { onSessionExpired(); return; }
      setLinkError(t("family.error.sendCode"));
    } finally {
      setNewBusy(false);
    }
  }

  async function verifyNewMember() {
    setLinkError("");
    if (!challengeId) return;
    setNewBusy(true);
    const signal = controller.current?.signal;
    try {
      await client.verifyFamilyLink(challengeId, newCode.trim(), newName.trim(), signal);
      if (signal?.aborted) return;
      setLinkOk(true);
      resetNewFlow();
      setAddMode("none");
      await loadAll();
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      if (e instanceof ApiClientError) {
        // Only a genuine session expiry (code 'unauthorized') ends the
        // session; a wrong/expired code is 'otp_invalid' and stays inline.
        if (e.status === 401 && e.code === "unauthorized") { onSessionExpired(); return; }
        if (e.status === 401) setLinkError(t("family.error.verify"));
        else if (e.status === 409) setLinkError(t("family.error.duplicate"));
        else if (e.status === 429 && e.code === "family_limit") setLinkError(planText("familyLimit", { limit }));
        else setLinkError(t("family.error.generic"));
      } else {
        setLinkError(t("family.error.generic"));
      }
    } finally {
      setNewBusy(false);
    }
  }

  function resetNewFlow() {
    setNewFlow("idle");
    setNewPhone("");
    setNewCode("");
    setNewName("");
    setChallengeId(null);
    setNewBusy(false);
  }

  async function confirmRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    setLinkOk(false);
    setPOk(false);
    const signal = controller.current?.signal;
    try {
      await client.unlinkFamily(removing.userId, signal);
      if (signal?.aborted) return;
      setRemoving(null);
      await loadAll();
    } catch (e) {
      if (signal?.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
      if (e instanceof ApiClientError && e.status === 401) { onSessionExpired(); return; }
      setListError(t("family.error.remove"));
    } finally {
      setRemoveBusy(false);
    }
  }

  async function copyCode() {
    if (!memberCode) return;
    try {
      await navigator.clipboard.writeText(memberCode);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }

  function startNewMember() {
    resetNewFlow();
    setNewFlow("phone");
  }

  return (
    <section className="app-card family-card" aria-labelledby="family-heading">
      <h1 id="family-heading" className="app-card__title">{t("family.title")}</h1>
      <p className="app-card__sub">{familyT("family.managed.sub")}</p>

      {/* Primary: managed profiles */}
      <div className="family-managed" aria-live="polite">
        <div className="family-managed__head">
          <h2 className="family-managed__title">{familyT("family.managed.title")}</h2>
          <button
            type="button"
            className="button button--primary button--sm family-managed__primary"
            onClick={() => { setAddOpen((v) => !v); setPError(""); setPOk(false); }}
            aria-expanded={addOpen}
            disabled={listBusy || usedTotal >= limit}
          >
            {familyT("family.add.open")}
          </button>
        </div>
        <p className="family-managed__sub">{familyT("family.managed.sub")}</p>
        {listBusy && !listError ? (
          <p className="app-status">{t("records.loading")}</p>
        ) : (
          <>
            {listError && <><p className="field__hint field__hint--error" role="alert">{listError}</p><button type="button" className="button" disabled={listBusy} onClick={() => void loadAll()}>{t("records.error.tryAgain")}</button></>}
            {pOk && <p className="field__hint" role="status">{familyT("family.form.saved")}</p>}
            {linkOk && <p className="field__hint" role="status">{t("family.linked.status")}</p>}
            {people.length === 0 && !listError && <p className="family-members__empty">{familyT("family.managed.empty")}</p>}
            <ul className="family-managed__list">
              {people.map((p) => (
                <li key={p.id} className="family-managed__item">
                  <span>
                    <span className="family-managed__name">{p.displayName}</span>
                    {" · "}
                    <span className="family-managed__rel">{relLabel(p.relationship)}</span>
                  </span>
                  <button
                    type="button"
                    className="button button--sm family-managed__view"
                    onClick={() => onSelectPerson?.(p.id)}
                    disabled={!onSelectPerson}
                    title={!onSelectPerson ? familyT("family.managed.viewReports") : undefined}
                  >
                    {familyT("family.managed.viewReports")}
                  </button>
                </li>
              ))}
            </ul>
            <p className="family-managed__count">{familyT("family.managed.count", { used: usedTotal, limit })}</p>
          </>
        )}

        {addOpen && (
          <form className="family-add" onSubmit={(e) => { void saveManagedPerson(e); }} noValidate aria-label={familyT("family.add.title")}>
            <h3 className="family-add__title">{familyT("family.add.title")}</h3>
            <label className="auth-card__label" htmlFor="family-p-name">{familyT("family.form.name")}</label>
            <div className="field">
              <input
                id="family-p-name"
                maxLength={120}
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                autoComplete="off"
                required
              />
            </div>
            <label className="auth-card__label" htmlFor="family-p-rel">{familyT("family.form.relationship")}</label>
            <div className="field">
              <select
                id="family-p-rel"
                value={pRel}
                onChange={(e) => setPRel(e.target.value as ManagedRelationship | "")}
                required
              >
                <option value="">{familyT("family.form.relationshipRequired")}</option>
                {RELATIONSHIPS.filter(r=>r!=="self").map((r) => (
                  <option key={r} value={r}>{familyT(`family.rel.${r}`)}</option>
                ))}
              </select>
            </div>
            <label className="auth-card__label" htmlFor="family-p-dob">{familyT("family.form.dob")}</label>
            <div className="field">
              <input
                id="family-p-dob"
                type="date"
                value={pDob}
                max={dateIso(0)}
                onChange={(e) => setPDob(e.target.value)}
              />
            </div>
            <label className="auth-card__label" htmlFor="family-p-phone">{familyT("family.form.phone")}</label>
            <div className="field">
              <input
                id="family-p-phone"
                inputMode="tel"
                autoComplete="off"
                maxLength={15}
                placeholder="Optional"
                value={pPhone}
                onChange={(e) => setPPhone(e.target.value)}
              />
            </div>
            <p className="family-add__help">{familyT("family.form.phoneHelp")}</p>
            <p className="family-add__help">{familyT("family.form.phoneNote")}</p>
            <label className="family-add__consent" htmlFor="family-p-consent">
              <input
                id="family-p-consent"
                type="checkbox"
                checked={pConsent}
                onChange={(e) => setPConsent(e.target.checked)}
                required
              />
              <span>{familyT("family.form.consent")}</span>
            </label>
            {pError && <p className="field__hint field__hint--error" role="alert">{pError}</p>}
            <div className="form-actions">
              <button className="button button--primary" type="submit" disabled={pBusy || !pName.trim() || !pRel || !pConsent}>
                {pBusy ? familyT("family.form.saving") : familyT("family.form.save")}
              </button>
              <button className="button" type="button" onClick={() => { resetAddForm(); setAddOpen(false); }} disabled={pBusy}>
                {familyT("family.form.cancel")}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Secondary: account linking (does not share records) */}
      <details className="family-link-details">
        <summary>{familyT("family.link.toggle")}</summary>      <div className="family-code">
        <span className="auth-card__label">{t("family.memberCode.label")}</span>
        <div className="family-code__row">
          {memberCode ? (
            <>
              <code className="family-code__value">{memberCode}</code>
              <button type="button" className="button button--sm" onClick={copyCode} disabled={copied === "idle" ? false : copied === "ok"}>
                {copied === "ok" ? t("family.copied") : t("family.copy")}
              </button>
              {copied === "fail" && <span className="field__hint--error family-copy-error" role="alert">{t("family.copyError")}</span>}
            </>
          ) : (
            <span className="family-code__muted">{t("family.memberCode.unavailable")}</span>
          )}
        </div>
      </div>


        <p className="family-link-details__note">{familyT("family.link.note")}</p>
        <div className="family-members" aria-live="polite">
          <h2 className="family-members__heading">{t("family.members.label", { count: members.length })}</h2>
          {members.length === 0 && !listError && <p className="family-members__empty">{t("family.members.empty")}</p>}
          <ul className="family-members__list">
            {members.map((m) => (
              <li key={m.userId} className="family-member">
                <span className="family-members__name">{m.displayName}</span>
                <span className="family-members__meta">{t("family.linked", { date: formatDate(m.linkedAt.slice(0, 10)) })}</span>
                <button
                  type="button"
                  className="family-members__remove"
                  onClick={() => setRemoving(m)}
                  disabled={removeBusy}
                  aria-label={`${t("family.remove")} — ${m.displayName}`}
                >
                  {t("family.remove")}
                </button>
              </li>
            ))}
          </ul>
          <p className="family-limit-note">{planText("familyUsage", { used: usedTotal, limit })}</p>
          <p className="family-limit-note">{planText("access")}</p>
        </div>

        <div className="family-actions">
          <button
            type="button"
            className={`button family-tab${addMode === "existing" ? " is-active" : ""}`}
            onClick={() => { setAddMode(addMode === "existing" ? "none" : "existing"); setLinkError(""); setLinkOk(false); }}
            aria-expanded={addMode === "existing"}
            disabled={listBusy || usedTotal >= limit}
          >
            {t("family.addExisting")}
          </button>
          {phoneEnabled && <button
            type="button"
            className={`button family-tab${addMode === "new" ? " is-active" : ""}`}
            onClick={() => { setAddMode(addMode === "new" ? "none" : "new"); setLinkError(""); setLinkOk(false); if (addMode !== "new") startNewMember(); }}
            aria-expanded={addMode === "new"}
            disabled={listBusy || usedTotal >= limit}
          >
            {t("family.addNew")}
          </button>}
        </div>

        {addMode === "existing" && (
          <form className="family-form" onSubmit={(e) => { e.preventDefault(); void addExisting(); }} noValidate>
            <label className="auth-card__label" htmlFor="family-code-input">{t("family.codePlaceholder")}</label>
            <div className="field">
              <input id="family-code-input" maxLength={12} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" spellCheck={false} required />
            </div>
            {linkError && <p className="field__hint field__hint--error" role="alert">{linkError}</p>}
            <button className="button button--primary" type="submit" disabled={linkBusy || !code.trim()}>
              {linkBusy ? t("family.linking") : t("family.linkMember")}
            </button>
          </form>
        )}

        {phoneEnabled && addMode === "new" && newFlow === "phone" && (
          <form className="family-form" onSubmit={(e) => { e.preventDefault(); void sendNewMemberCode(); }} noValidate>
            <label className="auth-card__label" htmlFor="family-phone">{t("family.phoneLabel")}</label>
            <div className="field">
              <span className="field__prefix" aria-hidden="true">+91</span>
              <input id="family-phone" inputMode="numeric" maxLength={10} value={newPhone} onChange={(e) => setNewPhone(digitsOf(e.target.value))} autoComplete="off" required />
            </div>
            {linkError && <p className="field__hint field__hint--error" role="alert">{linkError}</p>}
            <div className="form-actions">
              <button className="button button--primary" type="submit" disabled={newBusy || digitsOf(newPhone).length !== 10}>
                {newBusy ? t("family.sending") : t("family.sendCode")}
              </button>
              <button className="button" type="button" onClick={() => { resetNewFlow(); setAddMode("none"); }} disabled={newBusy}>
                {t("family.back")}
              </button>
            </div>
          </form>
        )}

        {phoneEnabled && addMode === "new" && newFlow === "verify" && (
          <form className="family-form" onSubmit={(e) => { e.preventDefault(); void verifyNewMember(); }} noValidate>
            <label className="auth-card__label" htmlFor="family-otp">{t("family.otpLabel")}</label>
            <div className="field">
              <input id="family-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder={t("family.otpPlaceholder")} value={newCode} onChange={(e) => setNewCode(digitsOf(e.target.value))} required />
            </div>
            <label className="auth-card__label" htmlFor="family-name">{t("family.nameLabel")}</label>
            <div className="field">
              <input id="family-name" maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} required />
            </div>
            {linkError && <p className="field__hint field__hint--error" role="alert">{linkError}</p>}
            <div className="form-actions">
              <button className="button button--primary" type="submit" disabled={newBusy || newCode.length !== 6 || !newName.trim()}>
                {newBusy ? t("family.verifying") : t("family.verifyAndLink")}
              </button>
              <button className="button" type="button" onClick={() => setNewFlow("phone")} disabled={newBusy}>
                {t("family.back")}
              </button>
            </div>
          </form>
        )}
      </details>

      <p className="family-synthetic">{familyT("family.synthetic")}</p>

      {removing && (
        <div className="confirm-overlay" role="presentation" onClick={() => !removeBusy && setRemoving(null)}>
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !removeBusy) { e.preventDefault(); setRemoving(null); }
              if (e.key === "Tab") {
                const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
                if (buttons.length < 1) return;
                const first = buttons[0], last = buttons[buttons.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
              }
            }}
          >
            <h2 id="confirm-title" className="confirm-dialog__title">{t("family.confirm.title")}</h2>
            <p className="confirm-dialog__body">{t("family.confirm.body", { name: removing.displayName })}</p>
            <div className="confirm-dialog__actions">
              <button ref={removalConfirmedRef} className="button button--primary" type="button" onClick={() => void confirmRemove()} disabled={removeBusy}>
                {t("family.confirm.yes")}
              </button>
              <button className="button" type="button" onClick={() => setRemoving(null)} disabled={removeBusy}>
                {t("family.confirm.no")}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
