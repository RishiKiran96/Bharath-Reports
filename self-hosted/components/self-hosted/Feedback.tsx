"use client";
import { useMemo, useState, type FormEvent } from 'react';
import { ApiClient } from '@/lib/api/client';
import { useLanguage } from '@/lib/preferences/use-language';
import { entryText } from '@/lib/i18n/entry';
import { Modal } from './Modal';

export function Feedback({ page }: { page: string }) {
  const { lang } = useLanguage();
  const copy = entryText(lang);
  const client = useMemo(() => new ApiClient(), []);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('suggestion');
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle'|'sending'|'error'|'done'>('idle');
  function close() { setOpen(false); setMessage(''); setState('idle'); setCategory('suggestion'); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setState('sending');
    try { await client.feedback(page, category, message, AbortSignal.timeout(10_000)); setMessage(''); setState('done'); }
    catch { setState('error'); }
  }
  return <>
    <button type="button" className="feedback-launch" onClick={() => setOpen(true)}> <span aria-hidden="true">✎</span> {copy.feedback}</button>
    {open && <Modal title={copy.feedbackTitle} busy={state === 'sending'} onClose={close}>
      {state === 'done' ? <p role="status">{copy.thanks}</p> : <form className="feedback-form" onSubmit={submit}>
        <p>{copy.feedbackHint}</p>
        <select aria-label={copy.feedback} value={category} onChange={e => setCategory(e.target.value)}>
          <option value="suggestion">{copy.suggestion}</option><option value="problem">{copy.problem}</option><option value="other">{copy.other}</option>
        </select>
        <textarea aria-label={copy.feedbackMessage} value={message} onChange={e => setMessage(e.target.value)} maxLength={1000} rows={4} required />
        {state === 'error' && <p role="alert">{copy.error}</p>}
        <button className="button button--primary" disabled={state === 'sending' || !message.trim()}>{copy.send}</button>
      </form>}
    </Modal>}
  </>;
}
