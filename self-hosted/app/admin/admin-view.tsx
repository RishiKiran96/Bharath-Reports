"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { ApiClient, ApiClientError, type AdminRange } from "@/lib/api/client";
import AdminOverview from "@/components/self-hosted/AdminOverview";
import AdminUsage from "@/components/self-hosted/AdminUsage";
import AdminUsers from "@/components/self-hosted/AdminUsers";
import AdminFeedback from "@/components/self-hosted/AdminFeedback";
import AdminInfrastructure from "@/components/self-hosted/AdminInfrastructure";
import AdminSecurity from "@/components/self-hosted/AdminSecurity";
import {
  ADMIN_RANGES,
  ErrorBlock,
  LoadingBlock,
  adminErrorText,
  isUnauthorizedError,
} from "@/components/self-hosted/AdminShared";
import "../../components/self-hosted/admin.css";

type AdminTab = "overview" | "usage" | "users" | "feedback" | "infrastructure" | "security";
type AuthState = "checking" | "unauthenticated" | "authenticated";

const TABS: { id: AdminTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "usage", label: "Usage" },
  { id: "users", label: "Users" },
  { id: "feedback", label: "Feedback" },
  { id: "infrastructure", label: "Infrastructure" },
  { id: "security", label: "Security" },
];

export default function AdminView() {
  const client = useMemo(() => new ApiClient(), []);
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNonce, setSessionNonce] = useState(0);
  const [admin, setAdmin] = useState<{ username: string } | null>(null);

  const [loginStage, setLoginStage] = useState<"credentials" | "mfa">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaExpiresIn, setMfaExpiresIn] = useState<number | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>("overview");
  const [range, setRange] = useState<AdminRange>("7d");
  const [unreadCount, setUnreadCount] = useState(0);

  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  const [systemDark, setSystemDark] = useState(false);

  const authAbortRef = useRef<AbortController | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    return () => authAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    client
      .adminSession(controller.signal)
      .then((session) => {
        if (controller.signal.aborted) return;
        setAdmin(session.admin);
        setAuthState("authenticated");
        setAuthNotice(null);
        setAuthError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorizedError(error)) {
          setAdmin(null);
          setAuthState("unauthenticated");
          return;
        }
        setSessionError(adminErrorText(error));
      });
    return () => controller.abort();
  }, [client, sessionNonce]);

  const handleUnauthorized = useCallback(() => {
    authAbortRef.current?.abort();
    setAdmin(null);
    setUnreadCount(0);
    setAuthState("unauthenticated");
    setLoginStage("credentials");
    setPassword("");
    setMfaCode("");
    setMfaExpiresIn(null);
    setAuthError(null);
    setAuthNotice("Your admin session ended. Sign in again.");
    setTab("overview");
  }, []);

  useEffect(() => {
    if (authState !== "authenticated") return;
    const controller = new AbortController();
    client
      .adminListFeedback({ limit: 1, offset: 0 }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setUnreadCount(data.unreadCount);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorizedError(error)) handleUnauthorized();
      });
    return () => controller.abort();
  }, [client, authState, handleUnauthorized]);

  function resolvedDark(): boolean {
    return theme === "dark" || (theme === null && systemDark);
  }

  function toggleTheme() {
    setTheme(resolvedDark() ? "light" : "dark");
  }

  function finishLogout(notice: string) {
    setAdmin(null);
    setUnreadCount(0);
    setAuthState("unauthenticated");
    setLoginStage("credentials");
    setPassword("");
    setMfaCode("");
    setMfaExpiresIn(null);
    setAuthError(null);
    setAuthNotice(notice);
    setLogoutError(null);
    setTab("overview");
  }

  async function logout() {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setLogoutError(null);
    try {
      await client.adminLogout();
      finishLogout("Signed out.");
    } catch (error: unknown) {
      if (isUnauthorizedError(error)) finishLogout("Signed out.");
      else setLogoutError(adminErrorText(error));
    } finally {
      setLogoutBusy(false);
    }
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setAuthError("Enter your username and password.");
      return;
    }
    authAbortRef.current?.abort();
    const controller = new AbortController();
    authAbortRef.current = controller;
    setAuthBusy(true);
    try {
      const challenge = await client.adminLogin(cleanUsername, password, controller.signal);
      if (controller.signal.aborted) return;
      setMfaExpiresIn(challenge.expiresInSeconds);
      setPassword("");
      setMfaCode("");
      setLoginStage("mfa");
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 401) {
        setAuthError("Invalid username or password.");
      } else if (error instanceof ApiClientError && error.status === 429) {
        setAuthError("Too many sign-in attempts. Wait a few minutes and try again.");
      } else if (error instanceof ApiClientError && error.status === 400) {
        setAuthError("Sign-in details were rejected. Check your input and try again.");
      } else {
        setAuthError(adminErrorText(error));
      }
    } finally {
      if (!controller.signal.aborted) setAuthBusy(false);
    }
  }

  async function submitMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    const code = mfaCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setAuthError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    authAbortRef.current?.abort();
    const controller = new AbortController();
    authAbortRef.current = controller;
    setAuthBusy(true);
    try {
      const session = await client.adminVerifyMfa(code, controller.signal);
      if (controller.signal.aborted) return;
      setAdmin(session.admin);
      setAuthState("authenticated");
      setLoginStage("credentials");
      setMfaCode("");
      setPassword("");
      setMfaExpiresIn(null);
      setAuthError(null);
      setAuthNotice(null);
      setUnreadCount(0);
      setTab("overview");
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 401) {
        setAuthError("Invalid or expired code. Try again or restart sign-in.");
      } else if (error instanceof ApiClientError && error.status === 429) {
        setAuthError("Too many verification attempts. Wait a few minutes and try again.");
      } else if (error instanceof ApiClientError && error.status === 400) {
        setAuthError("Verification code was rejected. Check the code and try again.");
      } else {
        setAuthError(adminErrorText(error));
      }
    } finally {
      if (!controller.signal.aborted) setAuthBusy(false);
    }
  }

  function backToCredentials() {
    authAbortRef.current?.abort();
    setLoginStage("credentials");
    setMfaCode("");
    setMfaExpiresIn(null);
    setAuthError(null);
    setAuthBusy(false);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    setTab(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  const dark = resolvedDark();

  return (
    <div className="admin-root" data-theme={theme ?? undefined}>
      <a className="admin-skip-link" href="#admin-main">
        Skip to main content
      </a>

      <header className="admin-header">
        <div className="admin-header__inner">
          <div className="admin-brand">
            <Image
              src="/bharath-reports-mark.png"
              alt=""
              width={40}
              height={40}
              unoptimized
              className="admin-brand__logo"
            />
            <div>
              <p className="admin-brand__eyebrow">Bharath Reports</p>
              <h1 className="admin-brand__title">Control Centre</h1>
            </div>
          </div>
          <div className="admin-header__actions">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              <span aria-hidden="true">{dark ? "☀" : "☾"}</span> {dark ? "Light mode" : "Dark mode"}
            </button>
            {authState === "authenticated" && admin && (
              <>
                <span className="admin-user">
                  Signed in as <strong>{admin.username}</strong>
                </span>
                <button
                  type="button"
                  className="admin-btn admin-btn--ghost"
                  onClick={logout}
                  disabled={logoutBusy}
                >
                  {logoutBusy ? "Signing out…" : "Sign out"}
                </button>
              </>
            )}
          </div>
        </div>
        {logoutError && (
          <p className="admin-error admin-header__error" role="alert">
            {logoutError}
          </p>
        )}
      </header>

      <main id="admin-main" className="admin-main">
        {authState === "checking" &&
          (sessionError ? (
            <div className="admin-auth">
              <div className="admin-auth-card">
                <ErrorBlock
                  message={sessionError}
                  onRetry={() => {
                    setSessionError(null);
                    setSessionNonce((n) => n + 1);
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="admin-auth">
              <LoadingBlock label="Checking admin session…" />
            </div>
          ))}

        {authState === "unauthenticated" && (
          <div className="admin-auth">
            <section className="admin-auth-card" aria-labelledby="admin-login-heading">
              <Image
                src="/bharath-reports-logo.png"
                alt="Bharath Reports"
                width={70}
                height={78}
                unoptimized
                className="admin-auth-card__logo"
              />
              <h2 id="admin-login-heading" className="admin-auth-card__title">
                {loginStage === "credentials" ? "Admin sign-in" : "Two-factor verification"}
              </h2>
              <p className="admin-auth-card__intro">
                {loginStage === "credentials"
                  ? "Sign in to the Control Centre to manage website health, usage, feedback, infrastructure and security."
                  : "Enter the 6-digit code from your authenticator app to finish signing in."}
              </p>

              {authNotice && (
                <p className="admin-notice" role="status">
                  {authNotice}
                </p>
              )}

              {loginStage === "credentials" ? (
                <form className="admin-form" onSubmit={submitCredentials} noValidate>
                  <div className="admin-field">
                    <label htmlFor="admin-username">Username</label>
                    <input
                      id="admin-username"
                      name="username"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      maxLength={64}
                      required
                      disabled={authBusy}
                    />
                  </div>
                  <div className="admin-field">
                    <label htmlFor="admin-password">Password</label>
                    <input
                      id="admin-password"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      maxLength={256}
                      required
                      disabled={authBusy}
                    />
                  </div>
                  {authError && (
                    <p className="admin-error" role="alert">
                      {authError}
                    </p>
                  )}
                  <div className="admin-form__actions">
                    <button type="submit" className="admin-btn admin-btn--primary" disabled={authBusy}>
                      {authBusy ? "Signing in…" : "Continue"}
                    </button>
                  </div>
                </form>
              ) : (
                <form className="admin-form" onSubmit={submitMfa} noValidate>
                  <p className="admin-hint" role="status">
                    {mfaExpiresIn !== null
                      ? `This verification step expires in about ${Math.max(1, Math.ceil(mfaExpiresIn / 60))} minute${Math.ceil(mfaExpiresIn / 60) === 1 ? "" : "s"}.`
                      : "The verification step expires shortly."}
                  </p>
                  <div className="admin-field">
                    <label htmlFor="admin-mfa">Authentication code</label>
                    <input
                      id="admin-mfa"
                      name="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={mfaCode}
                      onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                      required
                      disabled={authBusy}
                    />
                  </div>
                  {authError && (
                    <p className="admin-error" role="alert">
                      {authError}
                    </p>
                  )}
                  <div className="admin-form__actions">
                    <button type="submit" className="admin-btn admin-btn--primary" disabled={authBusy}>
                      {authBusy ? "Verifying…" : "Verify and sign in"}
                    </button>
                    <button
                      type="button"
                      className="admin-btn admin-btn--ghost"
                      onClick={backToCredentials}
                      disabled={authBusy}
                    >
                      Use a different account
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}

        {authState === "authenticated" && admin && (
          <div className="admin-dashboard">
            <nav className="admin-tabs" role="tablist" aria-label="Control Centre sections">
              {TABS.map((item, index) => (
                <button
                  key={item.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  id={`admin-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  aria-controls={`admin-panel-${item.id}`}
                  tabIndex={tab === item.id ? 0 : -1}
                  className={`admin-tab${tab === item.id ? " is-active" : ""}`}
                  onClick={() => setTab(item.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  {item.label}
                  {item.id === "feedback" && unreadCount > 0 && (
                    <span className="admin-tab__badge" aria-label={`${unreadCount} unread`}>
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>

            {tab !== "feedback" && tab !== "users" && (
              <div className="admin-toolbar">
                <div className="admin-range" role="group" aria-label="Time range">
                  {ADMIN_RANGES.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`admin-range__btn${range === option.value ? " is-active" : ""}`}
                      aria-pressed={range === option.value}
                      onClick={() => setRange(option.value)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <p className="admin-toolbar__hint">Range applies to Overview, Usage, Infrastructure and Security. Users and Feedback list all records.</p>
              </div>
            )}

            <div
              className="admin-tabpanel"
              role="tabpanel"
              id={`admin-panel-${tab}`}
              aria-labelledby={`admin-tab-${tab}`}
            >
              {tab === "overview" && (
                <AdminOverview client={client} range={range} onUnauthorized={handleUnauthorized} />
              )}
              {tab === "usage" && (
                <AdminUsage client={client} range={range} onUnauthorized={handleUnauthorized} />
              )}
              {tab === "users" && (
                <AdminUsers client={client} onUnauthorized={handleUnauthorized} />
              )}
              {tab === "feedback" && (
                <AdminFeedback
                  client={client}
                  onUnauthorized={handleUnauthorized}
                  initialUnreadCount={unreadCount}
                  onUnreadCountChange={setUnreadCount}
                />
              )}
              {tab === "infrastructure" && (
                <AdminInfrastructure client={client} range={range} onUnauthorized={handleUnauthorized} />
              )}
              {tab === "security" && (
                <AdminSecurity client={client} range={range} onUnauthorized={handleUnauthorized} />
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="admin-footer">
        <p>Bharath Reports · Control Centre · Internal operations</p>
      </footer>
    </div>
  );
}
