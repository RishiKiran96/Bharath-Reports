"use client";

import { useEffect, useState } from "react";

const features = [
  { number: "01", title: "Reports that stay sorted", copy: "Keep lab values, prescriptions and important notes arranged by date and person—without hunting through old chats." },
  { number: "02", title: "One place for your family", copy: "Create separate profiles for parents, children and the people you care for, all under one simple account." },
  { number: "03", title: "Your summary at a glance", copy: "See allergies, medicines, conditions and recent results together when you need them most." },
];

const steps = [
  ["1", "Create your account", "Sign in securely with your mobile number."],
  ["2", "Add a family profile", "Start with yourself, then add anyone you care for."],
  ["3", "Build your health history", "Type in report values and important medical notes."],
];

function Brand({ compact = false }: { compact?: boolean }) {
  return <a className={`brand ${compact ? "brand--compact" : ""}`} href="#top" aria-label="Bharath Reports home"><img src="/bharath-reports-mark.png" alt="" /><span><strong>Bharath</strong> Reports</span></a>;
}

function LoginDialog({ onClose }: { onClose: () => void }) {
  const [phone, setPhone] = useState("");
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", closeOnEscape);
    document.body.classList.add("modal-open");
    return () => { document.removeEventListener("keydown", closeOnEscape); document.body.classList.remove("modal-open"); };
  }, [onClose]);
  return <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="login-dialog" role="dialog" aria-modal="true" aria-labelledby="login-title" onMouseDown={(e) => e.stopPropagation()}>
      <button className="dialog-close" onClick={onClose} aria-label="Close login">×</button>
      <div className="dialog-mark"><img src="/bharath-reports-mark.png" alt="" /></div>
      <p className="eyebrow">Welcome back</p><h2 id="login-title">View your health records</h2>
      <p>Enter your mobile number. We’ll send a one-time password to verify it.</p>
      <label htmlFor="phone">Mobile number</label>
      <div className="phone-field"><span>+91</span><input id="phone" autoFocus inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="98765 43210" /></div>
      <button className="button button--primary button--full" disabled={phone.length !== 10}>Continue securely</button>
      <small>This prototype does not send an OTP yet.</small>
    </section>
  </div>;
}

export default function Home() {
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  return <main id="top">
    <header className="site-header"><div className="shell header-inner">
      <Brand compact />
      <nav className={menuOpen ? "nav nav--open" : "nav"} aria-label="Primary navigation">
        <a href="#how" onClick={() => setMenuOpen(false)}>How it works</a><a href="#family" onClick={() => setMenuOpen(false)}>For families</a><a href="#privacy" onClick={() => setMenuOpen(false)}>Privacy</a>
        <button className="button button--small button--primary" onClick={() => setLoginOpen(true)}>View my reports</button>
      </nav>
      <button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span /><span /></button>
    </div></header>

    <section className="hero shell">
      <div className="hero-copy">
        <div className="trust-pill"><span className="pulse-dot" /> Your personal health record</div>
        <h1>Every report.<br /><em>One clear story.</em></h1>
        <p className="hero-lead">Bharath Reports gives you and your family a calm, organised home for health records—ready whenever you need them.</p>
        <div className="hero-actions"><button className="button button--primary" onClick={() => setLoginOpen(true)}>View my reports <span>→</span></button><a className="button button--ghost" href="#how">See how it works</a></div>
        <div className="hero-note"><div className="avatar-stack"><span>R</span><span>S</span><span>♡</span></div><p><strong>Made for the whole family</strong><br />Separate records, one account.</p></div>
      </div>
      <div className="hero-visual" aria-label="Example Bharath Reports health summary">
        <div className="orbit orbit--one" /><div className="orbit orbit--two" />
        <article className="health-card">
          <div className="health-card__top"><div><span className="card-label">MY HEALTH CARD</span><h2>Rishi Kiran</h2><p>Male · 29 years · O+</p></div><div className="profile-initial">RK</div></div>
          <div className="card-alert"><span>!</span><p><small>ALLERGY</small><strong>Penicillin</strong></p><b>Important</b></div>
          <div className="card-grid"><div><small>LAST UPDATED</small><strong>18 Aug 2026</strong></div><div><small>ACTIVE MEDICINES</small><strong>2 medicines</strong></div><div><small>RECENT REPORTS</small><strong>7 entries</strong></div><div><small>FAMILY PROFILES</small><strong>3 people</strong></div></div>
          <div className="latest-report"><div className="report-icon"><i /><i /><i /></div><div><small>LATEST REPORT</small><strong>Complete blood count</strong><span>Added 12 August</span></div><b>›</b></div>
        </article>
        <div className="floating-tag floating-tag--safe"><span>✓</span><div><small>SECURE ACCESS</small><strong>Verified by OTP</strong></div></div>
        <div className="floating-tag floating-tag--family"><div className="mini-people"><i /><i /><i /></div><div><small>YOUR FAMILY</small><strong>3 profiles together</strong></div></div>
      </div>
    </section>

    <section className="marquee" aria-label="Product benefits"><div>HEALTH HISTORY <i /> FAMILY PROFILES <i /> REPORTS BY DATE <i /> EASY ACCESS <i /> HEALTH HISTORY <i /> FAMILY PROFILES</div></section>

    <section className="section shell" id="family">
      <div className="section-heading"><div><p className="eyebrow">Designed around real families</p><h2>Less searching.<br />More understanding.</h2></div><p>Health records arrive from many places. Bharath Reports brings the details that matter into one quiet, understandable space.</p></div>
      <div className="feature-grid">{features.map((feature) => <article className="feature-card" key={feature.number}><span>{feature.number}</span><div className={`feature-shape shape-${feature.number}`}><i /><i /><i /></div><h3>{feature.title}</h3><p>{feature.copy}</p></article>)}</div>
    </section>

    <section className="story-panel shell" id="privacy">
      <div className="story-art"><div className="family-ring"><div className="family-core">BR</div><span className="member member--one">You</span><span className="member member--two">Amma</span><span className="member member--three">Nanna</span></div></div>
      <div className="story-copy"><p className="eyebrow">Personal by design</p><h2>Your family’s health story belongs together.</h2><p>Keep each person’s details separate, while staying close enough to find the right record at the right moment.</p><ul><li><span>✓</span> Separate profile for every family member</li><li><span>✓</span> Important allergies and medicines up front</li><li><span>✓</span> Mobile-number verification for access</li></ul><button className="text-link" onClick={() => setLoginOpen(true)}>Start your family record <span>→</span></button></div>
    </section>

    <section className="section steps-section shell" id="how"><div className="section-heading section-heading--center"><div><p className="eyebrow">Simple from the first tap</p><h2>From scattered to sorted<br />in three small steps.</h2></div></div><div className="steps">{steps.map(([number, title, copy]) => <article key={number}><span>{number}</span><h3>{title}</h3><p>{copy}</p></article>)}</div></section>

    <section className="cta-section"><div className="shell cta-inner"><div className="cta-mark"><img src="/bharath-reports-mark.png" alt="" /></div><p className="eyebrow">Your records are worth remembering</p><h2>Start your health story today.</h2><p>Simple to begin. Easy to keep. Made for everyone you care about.</p><button className="button button--light" onClick={() => setLoginOpen(true)}>View my reports <span>→</span></button></div></section>

    <footer><div className="shell footer-grid"><Brand compact /><p>Personal health records, made simple for Indian families.</p><div><a href="#privacy">Privacy</a><a href="#how">How it works</a><button onClick={() => setLoginOpen(true)}>Login</button></div></div><div className="shell footer-bottom"><span>© 2026 Bharath Reports</span><span>Organises your records. Does not provide medical advice.</span></div></footer>
    {loginOpen && <LoginDialog onClose={() => setLoginOpen(false)} />}
  </main>;
}
