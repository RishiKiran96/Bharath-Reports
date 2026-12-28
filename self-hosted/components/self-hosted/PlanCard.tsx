"use client";

import { useEffect, useState } from "react";
import { ApiClient, ApiClientError, type Subscription } from "@/lib/api/client";
import { planText as p } from "@/lib/i18n/plans";
import { formatDate } from "./format";

export function PlanCard({ client, onSessionExpired }: { client: ApiClient; onSessionExpired: () => void }) {
  const [plan, setPlan] = useState<Subscription | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    client.getSubscription(ac.signal).then((data) => {
      if (!ac.signal.aborted) setPlan(data);
    }).catch((error) => {
      if (ac.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 401) onSessionExpired();
      else setFailed(true);
    });
    return () => ac.abort();
  }, [client, retry, onSessionExpired]);
  return (
    <section className="app-card plan-card" aria-labelledby="plan-heading">
      <p className="plan-eyebrow">Bharath Reports / Plus</p>
      <h1 id="plan-heading" className="app-card__title">{p("title")}</h1>
      <p className="app-card__sub">{p("intro")}</p>
      {failed ? <div role="alert"><p>{p("error")}</p><button className="button" onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>{p("retry")}</button></div>
        : !plan ? <p role="status">{p("loading")}</p> : <>
          <div className="plan-status">
            <div><span className="plan-eyebrow">{p("current")}</span><h2>{p(plan.plan === "plus" ? "plus" : "free")}</h2>
              {plan.status === "expired" && <p>{p("ended")}</p>}
              {plan.status === "canceling" && <p>{p("canceling")}</p>}
              {plan.plan === "plus" && plan.periodEnd && <p>{p("until")} {formatDate(plan.periodEnd.slice(0, 10))}</p>}
            </div>
            <div className="plan-usage"><label htmlFor="ocr-usage">{p("usage")}</label>
              <div className="plan-usage__numbers"><strong>{plan.usage.ocrThisMonth} / {plan.limits.ocrPerMonth}</strong><span>{Math.max(0, plan.limits.ocrPerMonth - plan.usage.ocrThisMonth)} {p("remaining")}</span></div>
              <progress id="ocr-usage" value={Math.min(plan.usage.ocrThisMonth, plan.limits.ocrPerMonth)} max={plan.limits.ocrPerMonth} />
              <p className="field__hint">{p("reset")}</p>
            </div>
          </div>
          <div className="plan-table-wrap"><table className="plan-table">
            <caption className="visually-hidden">{p("feature")}</caption>
            <thead><tr><th scope="col">{p("feature")}</th><th scope="col">{p("free")}</th><th scope="col">{p("plus")}</th></tr></thead>
            <tbody>{(["text", "care", "export"] as const).map((key) => <tr key={key}><th scope="row">{p(key)}</th><td>{p("included")}</td><td>{p("included")}</td></tr>)}
              <tr><th scope="row">{p("family")}</th><td>3</td><td>10</td></tr>
              <tr><th scope="row">{p("scans")}</th><td>10</td><td>60</td></tr>
            </tbody>
          </table></div>
          <div className="plan-launch"><p>{plan.monthlyPriceInr === null ? p("priceLater") : <><strong>₹{plan.monthlyPriceInr}</strong> {p("month")}</>}</p><span className="plan-badge">{p("soon")}</span></div>
        </>}
      <div className="plan-footnotes"><p>{p("storage")}</p><p>{p("keep")}</p><p>{p("access")}</p></div>
    </section>
  );
}
