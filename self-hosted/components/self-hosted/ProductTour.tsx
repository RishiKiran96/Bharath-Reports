"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiClient, ApiClientError } from '@/lib/api/client';
import { entryText } from '@/lib/i18n/entry';
import { t } from '@/lib/i18n/strings';
import { useLanguage } from '@/lib/preferences/use-language';

type TourTab = 'all'|'family'|'diabetes'|'hypertension'|'plan';
const tabs: TourTab[] = ['all','family','diabetes','hypertension','plan'];
export function ProductTour({ onVisit, activeTab, onSessionExpired }: { onVisit: (tab: TourTab) => void; activeTab: TourTab; onSessionExpired?: () => void }) {
  const { lang } = useLanguage();
  const copy = entryText(lang);
  const client = useMemo(() => new ApiClient(), []);
  const [step, setStep] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // The parent mounts this only once the profile exists. Check the server
  // for first-run onboarding while on the records home, without navigating
  // away from a tab the user chooses while that check is in flight.
  const checkedRef = useRef(false);
  const serverCompletedRef = useRef(false);
  const interactedRef = useRef(false);
  const completionRef = useRef<AbortController | null>(null);
  useEffect(() => {
    if (activeTab !== 'all' || checkedRef.current || interactedRef.current) return;
    const ac = new AbortController();
    void client.getOnboarding(ac.signal).then(result => {
      if (ac.signal.aborted || interactedRef.current) return;
      checkedRef.current = true;
      serverCompletedRef.current = result.completed;
      if (!result.completed) setStep(0);
    }).catch(e => {
      if (!ac.signal.aborted && e instanceof ApiClientError && e.status === 401) onSessionExpired?.();
    });
    return () => ac.abort();
  }, [activeTab, client, onSessionExpired]);
  useEffect(() => () => completionRef.current?.abort(), []);

  function visit(n: number) {
    interactedRef.current = true;
    setError(false);
    setStep(n);
    onVisit(tabs[n]);
  }
  async function persistCompletion() {
    if (serverCompletedRef.current || completionRef.current) return;
    const ac = new AbortController();
    completionRef.current = ac;
    setBusy(true); setError(false);
    try {
      await client.completeOnboarding(AbortSignal.any([ac.signal, AbortSignal.timeout(10_000)]));
      if (ac.signal.aborted) return;
      serverCompletedRef.current = true;
    }
    catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof ApiClientError && e.status === 401) { onSessionExpired?.(); return; }
      setError(true);
    } finally {
      completionRef.current = null;
      if (!ac.signal.aborted) setBusy(false);
    }
  }
  function complete() {
    interactedRef.current = true;
    setStep(null);
    onVisit('all');
    void persistCompletion();
  }
  const steps = [[copy.reports, copy.reportsCopy], [copy.family, copy.familyCopy], [copy.diabetes, copy.diabetesCopy], [copy.hypertension, copy.hypertensionCopy], [copy.plan, copy.planCopy]];
  if (step === null) return <>
    <button className="nav-edge__cta" type="button" disabled={busy} onClick={() => visit(0)}>{copy.tour}</button>
    {error && <div className="field__hint field__hint--error" role="alert">
      <span>{t('records.tour.saveError')}</span>{' '}
      <button className="text-link" type="button" onClick={() => void persistCompletion()}>{t('records.error.tryAgain')}</button>
    </div>}
  </>;
  return <section className="product-tour" aria-label={copy.tour} aria-live="polite">
    <p className="tour-progress">{copy.progress.replace('{n}', String(step+1)).replace('{total}', String(steps.length))}</p>
    <progress max={steps.length} value={step+1} aria-label={copy.progress.replace('{n}', String(step+1)).replace('{total}', String(steps.length))} />
    <h2>{steps[step][0]}</h2><p>{steps[step][1]}</p>
    <div className="tour-actions"><button className="text-link" type="button" disabled={busy} onClick={complete}>{copy.skip}</button>
      {step > 0 && <button className="button entry-outline" type="button" disabled={busy} onClick={() => visit(step-1)}>{copy.back}</button>}
      <button className="button button--primary" type="button" disabled={busy} onClick={() => step+1 === steps.length ? complete() : visit(step+1)}>{step+1 === steps.length ? copy.finish : copy.next}</button></div>
  </section>;
}
