"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiClient, ApiClientError } from "@/lib/api/client";
import { t } from "@/lib/i18n/strings";
import { useLanguage } from "@/lib/preferences/use-language";
import { setLanguage } from "@/lib/preferences/language";

type Stage = "credentials" | "otp";

export default function LoginPage() {
  const router = useRouter();
  const client = useMemo(() => new ApiClient(), []);
  const { lang, ready } = useLanguage();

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
    } catch {
      if (ac.signal.aborted) return; // stale response after back/logout/unmount
      setError(t("error.login.verifyFailed"));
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

  const digit = (v: string) => v.replace(/\D/g, "");
  const prettyPhone = `+91 ${phone.slice(0, 5)} ${phone.slice(5)}`;

  if (!ready) return <main className="auth-page"><p className="app-status" role="status">Bharath Reports…</p></main>;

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
        {stage === "credentials" ? (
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
              disabled={busy || phone.length !== 10 || inviteToken.trim().length === 0}
            >
              {busy ? t("login.checking") : t("login.continue")}
            </button>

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
    </main>
  );
}
