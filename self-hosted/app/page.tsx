import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

const QUOTES = [
  "Your reports, your story.",
  "Access your reports, anytime, anywhere.",
  "Your family’s health, in one calm place.",
];

const STEPS = [
  { title: "Link your mobile number", copy: "No password. No long form." },
  { title: "Get an OTP", copy: "A one-time code, delivered outside the app." },
  { title: "Store your report data", copy: "Type a value. Save it. Find it later." },
];

export default function Home() {
  return (
    <main>
      <header className="nav-edge">
        <a className="brand" href="#top" aria-label="Bharath Reports — back to top">
          <Image src="/bharath-reports-logo.png" alt="Bharath Reports" width={70} height={78} unoptimized />
        </a>
        <Link className="nav-edge__cta" href="/login">Sign in</Link>
      </header>

      <section className="hero" id="top" aria-label="Bharath Reports">
        <div className="hero__mast reveal" style={{ "--i": 0 } as CSSProperties}>
          <h1 className="hero__wordmark">
            <span>Bharath</span>
            <span>Reports</span>
          </h1>
          <p className="hero__caption">Private. Secure. Accessible.</p>
        </div>

        <div className="hero__base reveal" style={{ "--i": 1 } as CSSProperties}>
          <div className="hero__quotes">
            <p className="hero__quote is-active">{QUOTES[0]}</p>
          </div>
          <Link className="button button--primary hero__store" href="/login">
            Sign in to store reports
          </Link>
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

          <Link className="button button--primary" href="/login">Get started</Link>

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
