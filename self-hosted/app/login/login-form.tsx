"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiClient, ApiClientError } from "@/lib/api/client";
import { t } from "@/lib/i18n/strings";
import { useLanguage } from "@/lib/preferences/use-language";
import { entryText } from "@/lib/i18n/entry";
import { Feedback } from "@/components/self-hosted/Feedback";
import { setLanguage } from "@/lib/preferences/language";

type Stage = "credentials" | "otp";

export default function LoginPage({ initialSignup, initialGoogleError, initialExpired, initialLogoutFailed }: { initialSignup: boolean; initialGoogleError: boolean; initialExpired?: boolean; initialLogoutFailed?: boolean }) {
  const router = useRouter();
  const client = useMemo(() => new ApiClient(), []);
  const { lang, ready } = useLanguage();

  const copy = entryText(lang);
  const [signup, setSignup] = useState(initialSignup);
  const [showMobile, setShowMobile] = useState(false);
  const [phoneEnabled, setPhoneEnabled] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [emailChallenge, setEmailChallenge] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleError, setGoogleError] = useState(initialGoogleError);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const skipSessionCheck = Boolean(initialExpired || initialGoogleError || initialLogoutFailed);
  const [sessionCheckFinished, setSessionCheckFinished] = useState(false);
  const checkingSession = !skipSessionCheck && !sessionCheckFinished;
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [optionsRetry, setOptionsRetry] = useState(0);
  useEffect(() => {
    if (skipSessionCheck) return;
    const ac = new AbortController();
    void client.getSession(AbortSignal.any([ac.signal, AbortSignal.timeout(5_000)])).then(() => {
      if (!ac.signal.aborted) router.replace('/records');
    }).catch(() => { if (!ac.signal.aborted) setSessionCheckFinished(true); });
    return () => ac.abort();
  }, [client, router, skipSessionCheck]);
  useEffect(() => {
    const ac = new AbortController();
    void client.authOptions(ac.signal).then(options => {
      if (ac.signal.aborted) return;
      setOptionsFailed(false);
      setGoogleEnabled(options.google); setEmailEnabled(options.email); setPhoneEnabled(options.phone);
    }).catch(() => { if (!ac.signal.aborted) setOptionsFailed(true); });
    return () => ac.abort();
  }, [client, optionsRetry]);
  async function startGoogle() {
    setGoogleError(false); setGoogleBusy(true);
    try { const { url } = await client.googleStart(undefined, rememberMe); window.location.assign(url); }
    catch { setGoogleError(true); setGoogleBusy(false); }
  }

  async function retryLogout() {
    setLogoutBusy(true);
    try {
      await client.logout(AbortSignal.timeout(10_000));
      window.location.replace('/login');
    } catch {
      setLogoutBusy(false);
    }
  }

  const [stage, setStage] = useState<Stage>("credentials");
  const [phone, setPhone] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  async function submitCredentials(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await client.requestOtp(`+91${phone}`, inviteToken.trim(), ac.signal);
      if (ac.signal.aborted) return;
      // Contract: same 202 shape even if denied — no existence oracle.
      // We must not pretend success either: we show neutral "sent" copy only.
      setChallengeId(res.challengeId);
      setStage("otp");
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 429) {
        setError(t("error.login.tooMany"));
      } else if (e instanceof ApiClientError && e.status === 503) {
        setError(t("error.login.unavailable"));
      } else if (e instanceof ApiClientError) {
        setError(t("error.login.start"));
      } else {
        setError(t("error.login.unavailable"));
      }
    } finally {
      if (!ac.signal.aborted) setBusy(false);
    }
  }

  async function submitOtp(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      await client.verifyOtp(challengeId as string, code, ac.signal);
      if (ac.signal.aborted) return;
      setBusy(false);
      router.replace("/records");
    } catch (e) {
      if (ac.signal.aborted) return; // stale response after back/logout/unmount
      setError(
        e instanceof ApiClientError && e.status === 429
          ? t("error.login.tooMany")
          : t("error.login.verifyFailed"),
      );
      setBusy(false);
    }
  }

  function backToCredentials() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStage("credentials");
    setCode("");
    setChallengeId(null);
    setError("");
    setBusy(false);
  }

  async function submitEmail(event: FormEvent) {
    event.preventDefault(); setError(""); setBusy(true); abortRef.current?.abort();
    const ac = new AbortController(); abortRef.current = ac;
    try {
      if (emailChallenge) {
        await client.verifyEmailCode(emailChallenge, code, ac.signal);
        if (!ac.signal.aborted) router.replace('/records');
      } else {
        const response = await client.requestEmailCode(email, ac.signal);
        if (!ac.signal.aborted) { setEmailChallenge(response.challengeId); setCode(""); }
      }
    } catch (e) {
      if (!ac.signal.aborted) setError(e instanceof ApiClientError && e.status === 429 ? t('error.login.tooMany') : emailChallenge ? t('error.login.verifyFailed') : t('error.login.unavailable'));
    } finally { if (!ac.signal.aborted) setBusy(false); }
  }

  const digit = (v: string) => v.replace(/\D/g, "");
  const prettyPhone = `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

  if (!ready || checkingSession) return <main className="auth-page"><p className="app-status" role="status">Bharath Reports…</p></main>;

  if (initialLogoutFailed) return (
    <main className="auth-page">
      <div className="shell auth-shell">
        <section className="auth-card">
          <p role="alert" className="field__hint field__hint--error">{copy.logoutFailed}</p>
          <button type="button" className="button button--primary button--full" disabled={logoutBusy} onClick={retryLogout}>
            {logoutBusy ? t('login.checking') : copy.retryLogout}
          </button>
        </section>
      </div>
    </main>
  );

  return (
    <main className="auth-page">
      <header className="nav-edge">
        <Link className="brand" href="/" aria-label={t("login.brand.home")}>
          <Image src="/bharath-reports-logo.png" alt="Bharath Reports" width={70} height={78} unoptimized />
        </Link>
        <div className="lang-toggle" role="group" aria-label={t("records.langToggle.label")}>
          {(["en", "te", "kn"] as const).map((language) => <button key={language} type="button" className={`lang-toggle__btn${lang === language ? " is-active" : ""}`} aria-pressed={lang === language} onClick={() => setLanguage(language)}>{({ en: "EN", te: "తెలుగు", kn: "ಕನ್ನಡ" })[language]}</button>)}
        </div>
      </header>

      <div className="shell auth-shell">
        {initialExpired && <p role="alert" className="field__hint field__hint--error">{t("records.sessionExpired")}</p>}
        {optionsFailed && (
          <div className="auth-card__sub">
            <p role="alert" className="field__hint field__hint--error">{t("error.login.unavailable")}</p>
            <button type="button" className="text-link" onClick={() => setOptionsRetry((n) => n + 1)}>{t("records.error.tryAgain")}</button>
          </div>
        )}
        {stage === "credentials" && !showMobile ? (
          <section className="auth-card entry-auth">
            <h1 className="auth-card__title">{signup ? copy.signUp : copy.signIn}</h1>
            <p className="auth-card__sub">{copy.loginHint}</p>
            <div className="auth-mode" role="group" aria-label={copy.welcome}>
              <button type="button" aria-pressed={!signup} onClick={() => setSignup(false)}>{copy.signIn}</button>
              <button type="button" aria-pressed={signup} onClick={() => setSignup(true)}>{copy.signUp}</button>
            </div>
            <form onSubmit={submitEmail}>
              {emailChallenge ? <>
                <label className="auth-card__label" htmlFor="email-code">{copy.emailCode}</label>
                <p className="entry-auth-note">{copy.emailCodeHint}</p>
                <div className="field"><input id="email-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(digit(e.target.value))} required /></div>
                <button className="button button--primary button--full" disabled={busy || code.length !== 6} type="submit">{t('login.verify')}</button>
                <button className="text-link" type="button" disabled={busy} onClick={() => { setEmailChallenge(null); setCode(''); setError(''); }}>{copy.emailChange}</button>
              </> : <>
                <label className="auth-card__label" htmlFor="email-address">{copy.email}</label>
                <div className="field"><input id="email-address" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" required /></div>
                <button className="button button--primary button--full" disabled={!emailEnabled || busy || !email.trim()} type="submit">{busy ? t('login.checking') : copy.sendCode}</button>
                {!emailEnabled && <p className="entry-auth-note">{copy.emailPending}</p>}
              </>}
              {error && <p role="alert" className="field__hint--error">{error}</p>}
            </form>
            <div className="auth-divider" />
            <label className="app-consent" htmlFor="remember-google">
              <input id="remember-google" type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} disabled={!googleEnabled || googleBusy} aria-describedby="remember-google-hint" />
              <span>{copy.rememberGoogle}<br /><span id="remember-google-hint">{copy.rememberGoogleHint}</span></span>
            </label>
            <button className="google-button" type="button" onClick={startGoogle} disabled={!googleEnabled || googleBusy}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.5-.1-2.9-.4-4.3H24v8.2h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-15.1Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5a12.3 12.3 0 0 1-18.3-6.5H5.8v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6Z"/><path fill="#EA4335" d="M24 11.9c3 0 5.7 1 7.8 3.1l5.9-5.9A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 15.2l6.8 5.2A12 12 0 0 1 24 11.9Z"/></svg>
              {copy.google}
            </button>
            {!googleEnabled && <p className="entry-auth-note">{copy.googlePending}</p>}
            {googleError && <p role="alert" className="field__hint--error">{copy.googleFailed}</p>}
            {phoneEnabled && <button type="button" className="text-link" disabled={busy} onClick={() => { setEmailChallenge(null); setCode(""); setError(""); setShowMobile(true); }}>{copy.invite}</button>}
          </section>
        ) : stage === "credentials" ? (
          <form className="auth-card" onSubmit={submitCredentials} noValidate>
            <h1 className="auth-card__title">{t("login.title")}</h1>
            <p className="auth-card__sub">{t("login.subtitle")}</p>

            <label className="auth-card__label" htmlFor="phone">{t("login.phoneLabel")}</label>
            <div className={`field${error ? " field--error" : ""}`}>
              <span className="field__prefix" aria-hidden="true">+91</span>
              <input
                id="phone"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => setPhone(digit(e.target.value))}
                aria-describedby="login-hint"
                aria-invalid={error ? true : undefined}
                required
              />
            </div>

            <label className="auth-card__label" htmlFor="invite">{t("login.inviteLabel")}</label>
            <div className={`field${error ? " field--error" : ""}`}>
              <input
                id="invite"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder={t("login.invitePlaceholder")}
                value={inviteToken}
                onChange={(e) => setInviteToken(e.target.value)}
                required
              />
            </div>

            {error && <p className="field__hint field__hint--error" role="alert">{error}</p>}

            <button
              className="button button--primary button--full auth-card__submit"
              type="submit"
              disabled={busy || !/^[6-9]\d{9}$/.test(phone) || inviteToken.trim().length < 8}
            >
              {busy ? t("login.checking") : t("login.continue")}
            </button>

            <button className="text-link" type="button" disabled={busy} onClick={() => setShowMobile(false)}>{copy.back}</button>
            <p className="auth-card__note">
              {t("login.note.credentials")}
            </p>
          </form>
        ) : (
          <form className="auth-card" onSubmit={submitOtp} noValidate>
            <h1 className="auth-card__title">{t("login.otp.title")}</h1>
            <p className="auth-card__sub">
              {t("login.otp.subtitle", { phone: prettyPhone })}
            </p>

            <label className="auth-card__label" htmlFor="otp">{t("login.otp.label")}</label>
            <div className={`field${error ? " field--error" : ""}`}>
              <input
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder={t("login.otp.placeholder")}
                value={code}
                onChange={(e) => setCode(digit(e.target.value))}
                aria-invalid={error ? true : undefined}
                required
              />
            </div>

            {error && <p className="field__hint field__hint--error" role="alert">{error}</p>}

            <button
              className="button button--primary button--full auth-card__submit"
              type="submit"
              disabled={busy || code.length !== 6}
            >
              {busy ? t("login.verifying") : t("login.verify")}
            </button>

            <button className="text-link" type="button" onClick={backToCredentials} disabled={busy}>
              {t("login.useDifferentNumber")}
            </button>

            <p className="auth-card__note">{t("login.note.otp")}</p>
          </form>
        )}
      </div>
      <Feedback page="login" />
    </main>
  );
}
