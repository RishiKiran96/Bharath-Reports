"use client";
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ApiClient } from '@/lib/api/client';
import { entryText } from '@/lib/i18n/entry';
import { useLanguage } from '@/lib/preferences/use-language';
import { setLanguage } from '@/lib/preferences/language';
import TrendChart, { type TrendChartPoint } from '@/components/self-hosted/TrendChart';
import { Feedback } from '@/components/self-hosted/Feedback';

const samplePoints = (values: number[]): TrendChartPoint[] => values.map((value, index) => ({
  date: `2026-12-${String(3 + index * 3).padStart(2, '0')}`,
  time: null,
  value,
}));

const sampleLabels = {
  en: { blood: 'Complete blood count', cholesterol: 'Lipid profile', hemoglobin: 'Hemoglobin', platelets: 'Platelets', total: 'Total cholesterol', hdl: 'HDL cholesterol', glucose: 'Fasting glucose', systolic: 'Systolic', diastolic: 'Diastolic' },
  te: { blood: 'పూర్తి రక్త పరీక్ష', cholesterol: 'లిపిడ్ ప్రొఫైల్', hemoglobin: 'హీమోగ్లోబిన్', platelets: 'ప్లేట్‌లెట్లు', total: 'మొత్తం కొలెస్ట్రాల్', hdl: 'HDL కొలెస్ట్రాల్', glucose: 'ఉపవాస గ్లూకోజ్', systolic: 'సిస్టోలిక్', diastolic: 'డయాస్టోలిక్' },
  kn: { blood: 'ಸಂಪೂರ್ಣ ರಕ್ತ ಪರೀಕ್ಷೆ', cholesterol: 'ಲಿಪಿಡ್ ಪ್ರೊಫೈಲ್', hemoglobin: 'ಹಿಮೋಗ್ಲೋಬಿನ್', platelets: 'ಪ್ಲೇಟ್‌ಲೆಟ್‌ಗಳು', total: 'ಒಟ್ಟು ಕೊಲೆಸ್ಟ್ರಾಲ್', hdl: 'HDL ಕೊಲೆಸ್ಟ್ರಾಲ್', glucose: 'ಉಪವಾಸ ಗ್ಲೂಕೋಸ್', systolic: 'ಸಿಸ್ಟೊಲಿಕ್', diastolic: 'ಡಯಾಸ್ಟೊಲಿಕ್' },
};

export default function Home() {
  const router = useRouter();
  const { lang } = useLanguage();
  const copy = entryText(lang);
  const sample = sampleLabels[lang];
  useEffect(() => {
    const controller = new AbortController();
    void new ApiClient().getSession(controller.signal).then(() => {
      if (!controller.signal.aborted) router.replace('/records');
    }).catch(() => {
      // Guests and unavailable sessions can still use the public homepage.
    });
    return () => controller.abort();
  }, [router]);
  return <main className="entry-home" lang={lang}>
    <header className="nav-edge entry-nav">
      <Link className="brand" href="/" aria-label="Bharath Reports"><Image src="/namaste-fold.svg" alt="" width={42} height={46} unoptimized /><span className="entry-wordmark">Bharath<span>Reports</span></span></Link>
      <div className="entry-actions"><Link href="/login" className="nav-edge__cta">{copy.signIn}</Link><Link href="/login?mode=signup" className="button button--primary">{copy.signUp}</Link></div>
    </header>
    <section className="shell entry-hero">
      <div><h1>{copy.title}</h1><p className="entry-intro">{copy.intro}</p>
        <div className="entry-actions"><Link className="button button--primary" href="/login?mode=signup">{copy.signUp}</Link><Link className="button entry-outline" href="/login">{copy.signIn}</Link></div>
        <a className="entry-learn" href="#features">{copy.learn} ↓</a></div>
      <figure className="entry-report-preview">
        <div className="entry-screenshot-head"><Image src="/namaste-fold.svg" alt="" width={32} height={32} unoptimized /><strong>{copy.reports}</strong><span>{copy.sampleData}</span></div>
        <div className="entry-sample-reports">
          <article><div className="entry-sample-title"><h3>{sample.blood}</h3><time dateTime="2026-12-24">24 Dec 2026</time></div>
            <dl><div><dt>{sample.hemoglobin}</dt><dd>13.4 g/dL</dd></div><div><dt>{sample.platelets}</dt><dd>250 × 10³/µL</dd></div></dl>
          </article>
          <article><div className="entry-sample-title"><h3>{sample.cholesterol}</h3><time dateTime="2026-12-18">18 Dec 2026</time></div>
            <dl><div><dt>{sample.total}</dt><dd>182 mg/dL</dd></div><div><dt>{sample.hdl}</dt><dd>51 mg/dL</dd></div></dl>
          </article>
        </div>
        <figcaption>{copy.familyCopy}</figcaption>
      </figure>
    </section>
    <section className="shell entry-features" id="features">
      <h2>{copy.how}</h2>
      <ol className="entry-grid">
        {[[copy.step1, copy.step1Copy], [copy.step2, copy.step2Copy], [copy.step3, copy.step3Copy], [copy.step4, copy.step4Copy]].map(([title, body], index) => <li key={title}>
          <span className="entry-step-number" aria-hidden="true">{index + 1}</span>
          <div><h3>{title}</h3><p>{body}</p></div>
          {index < 3 && <span className="entry-step-arrow" aria-hidden="true">→</span>}
        </li>)}
      </ol>
    </section>
    <section className="shell entry-examples" aria-labelledby="examples-heading">
      <div className="entry-examples-heading"><h2 id="examples-heading">{copy.trendHeading}</h2><p>{copy.trendIntro}</p></div>
      <div className="entry-examples-grid">
        <div className="entry-example"><TrendChart series={[{ name: sample.glucose, points: samplePoints([142, 136, 148, 129, 132, 121, 125]) }]} unit="mg/dL" ariaLabel={copy.diabetesImageAlt} /><div className="entry-example-caption"><h3>{copy.diabetes}</h3><p>{copy.diabetesCopy}</p></div></div>
        <div className="entry-example"><TrendChart series={[{ name: sample.systolic, points: samplePoints([138, 134, 130, 135, 128, 129, 124]) }, { name: sample.diastolic, points: samplePoints([86, 83, 82, 84, 79, 77, 79]) }]} unit="mmHg" ariaLabel={copy.pressureImageAlt} /><div className="entry-example-caption"><h3>{copy.hypertension}</h3><p>{copy.hypertensionCopy}</p></div></div>
      </div>
      <p className="entry-sample-note">{copy.sampleNote}</p>
    </section>
    <section className="shell entry-transparency" aria-labelledby="transparency-heading">
      <h2 id="transparency-heading">{copy.transparency}</h2>
      <div className="entry-transparency__grid">
        <article>
          <h3>{copy.sourceTitle}</h3>
          <p>{copy.sourceCopy}</p>
          <div className="entry-transparency__links">
            <a href="https://github.com/RishiKiran96/Bharath-Reports" rel="noreferrer">{copy.sourceLink} <span aria-hidden="true">↗</span></a>
          </div>
        </article>
        <article><h3>{copy.trackingTitle}</h3><p>{copy.trackingCopy}</p></article>
        <article><h3>{copy.dataTitle}</h3><p>{copy.dataCopy}</p></article>
        <article><h3>{copy.photoPrivacyTitle}</h3><p>{copy.photoPrivacyCopy}</p></article>
      </div>
    </section>
    <footer className="foot-line"><div className="shell entry-footer"><p>© 2026 Bharath Reports · {copy.footer} · {copy.independent}</p><div className="entry-footer-controls"><Feedback page="home" /><div className="lang-toggle" role="group" aria-label="Language">{(['en','te','kn'] as const).map(l => <button key={l} className="lang-toggle__btn" lang={l} onClick={() => setLanguage(l)} aria-pressed={l === lang}>{({en:'EN',te:'తెలుగు',kn:'ಕನ್ನಡ'})[l]}</button>)}</div></div></div></footer>
  </main>;
}
