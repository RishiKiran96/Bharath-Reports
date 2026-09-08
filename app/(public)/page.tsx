"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";

const QUOTES = [
  "Your reports, your story.",
  "Access your reports, anytime, anywhere.",
  "Your family’s health, in one calm place.",
];

const STEPS = [
  { title: "Link your mobile number", copy: "No password. No long form." },
  { title: "Get an OTP", copy: "A one-time code, sent to your phone." },
  { title: "Store your report data", copy: "Type a value. Save it. Find it later." },
];

function LinkForm() {
  const [step, setStep] = useState<"phone" | "otp" | "done">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");

  function submitPhone(event: FormEvent) {
    event.preventDefault();
    if (phone.length !== 10) {
      setError("Enter your 10-digit mobile number.");
      return;
    }
    setError("");
    setStep("otp");
  }

  function submitOtp(event: FormEvent) {
    event.preventDefault();
    if (otp.length !== 6) {
      setError("Enter the 6-digit code.");
      return;
    }
    setError("");
    setStep("done");
  }

  function reset() {
    setStep("phone");
    setPhone("");
    setOtp("");
    setError("");
  }

  if (step === "done") {
    return (
      <div className="link-panel" id="link" aria-live="polite">
        <p className="link-panel__ok">
          <span className="dot" aria-hidden="true" /> Number linked.
        </p>
        <p className="link-panel__sub">Now you can store your reports. The full app is coming soon.</p>
        <button className="text-link" type="button" onClick={reset}>Use a different number</button>
      </div>
    );
  }

  const isPhone = step === "phone";

  return (
    <form className="link-panel" id="link" onSubmit={isPhone ? submitPhone : submitOtp} noValidate>
      <label className="link-panel__label" htmlFor={isPhone ? "phone" : "otp"}>
        {isPhone ? "Mobile number" : "One-time password"}
      </label>

      {isPhone ? (
        <div className={`field${error ? " field--error" : ""}`}>
          <span className="field__prefix" aria-hidden="true">+91</span>
          <input
            id="phone"
            inputMode="numeric"
            autoComplete="tel"
            maxLength={10}
            placeholder="98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
            aria-describedby="field-hint"
            aria-invalid={error ? true : undefined}
          />
        </div>
      ) : (
        <div className={`field${error ? " field--error" : ""}`}>
          <input
            id="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="6-digit code"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            aria-describedby="field-hint"
            aria-invalid={error ? true : undefined}
          />
        </div>
      )}

      <p className={`field__hint${error ? " field__hint--error" : ""}`} id="field-hint">
        {error || (isPhone ? "We’ll send a one-time password to verify it." : `We sent a code to +91 ${phone.slice(0, 5)} ${phone.slice(5)}.`)}
      </p>

      <button
        className="button button--primary button--full"
        type="submit"
        disabled={isPhone ? phone.length === 0 : otp.length === 0}
      >
        {isPhone ? "Link mobile number" : "Verify"}
      </button>

      {!isPhone && <button className="text-link" type="button" onClick={reset}>Use a different number</button>}

      <p className="link-panel__note">Prototype — no code is actually sent yet.</p>
    </form>
  );
}

export default function Home() {
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useRef(false);

  useEffect(() => {
    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useEffect(() => {
    if (reducedMotion.current || paused) return;
    const id = setInterval(() => setQuoteIndex((i) => (i + 1) % QUOTES.length), 4500);
    return () => clearInterval(id);
  }, [paused]);

  const pause = () => setPaused(true);
  const resume = () => setPaused(false);

  return (
    <main>
      <header className="nav-edge">
        <a className="brand" href="#top" aria-label="Bharath Reports — back to top">
          <Image src="/bharath-reports-logo.png" alt="Bharath Reports" width={560} height={627} priority />
        </a>
        <a className="nav-edge__cta" href="#link">Link mobile number</a>
      </header>

      <section className="hero" id="top" aria-label="Bharath Reports">
        <h1 className="hero__wordmark reveal" style={{ "--i": 0 } as CSSProperties}>
          <span>Bharath</span>
          <span>Reports</span>
        </h1>

        <div className="hero__base reveal" style={{ "--i": 1 } as CSSProperties}>
          <div
            className="hero__quotes"
            tabIndex={0}
            role="region"
            aria-label="Bharath Reports taglines — pauses on hover or focus"
            onMouseEnter={pause}
            onMouseLeave={resume}
            onFocus={pause}
            onBlur={resume}
          >
            {QUOTES.map((quote, i) => (
              <p key={quote} className={`hero__quote${i === quoteIndex ? " is-active" : ""}`} aria-hidden={i !== quoteIndex}>
                {quote}
              </p>
            ))}
          </div>
          <a className="button button--primary hero__store" href="#how">
            Store your reports <span aria-hidden="true">↓</span>
          </a>
        </div>
      </section>

      <section className="roadmap" id="how" aria-label="How it works">
        <div className="shell">
          <h2 className="roadmap__title">Three taps. That’s all.</h2>

          <ol className="steps">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="steps__num">{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </li>
            ))}
          </ol>

          <LinkForm />

          <p className="roadmap__privacy">
            <strong>We never collect your data for anything else.</strong> We never trade it.
          </p>
        </div>
      </section>

      <section className="about" id="about" aria-label="About Bharath Reports">
        <div className="shell">
          <h2 className="about__title">A private home for your family’s health records.</h2>
          <div className="about__body">
            <p>
              Bharath Reports keeps lab values, prescriptions and notes — sorted by person and by
              date. Make a profile for yourself, your children, your parents. Find the right record
              at the right moment, without hunting through old chats or cupboards.
            </p>
            <p>Report images are never required. Type the value, and it’s saved. Built in Vijayawada, for Indian families.</p>
          </div>
        </div>
      </section>

      <footer className="foot-line">
        <div className="shell">
          <p>© 2026 Bharath Reports · Private service, not affiliated with the Government of India · We never trade your data.</p>
        </div>
      </footer>
    </main>
  );
}
