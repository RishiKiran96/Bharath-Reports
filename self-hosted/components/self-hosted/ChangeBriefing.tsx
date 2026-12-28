"use client";

// WAVE-10 "What changed" briefing: latest report vs the most recent prior
// value of the same tests. Direction is movement relative to the printed
// lab range (toward/away) — arithmetic, never advice.

import { reportT } from "@/lib/i18n/reports";
import { formatDate } from "./format";
import FlagChip from "./FlagChip";
import type { Briefing, ChangeItem } from "./report-insights";

export default function ChangeBriefing({
  briefing,
  onTestOpen,
}: {
  briefing: Briefing;
  onTestOpen: (key: string, name: string) => void;
}) {
  const moved = briefing.items.filter(
    (i) => i.direction !== "same" || (i.delta !== null && i.delta !== 0) || (i.delta === null && i.prevText !== i.currText),
  );
  const pool = moved.length > 0 ? moved : briefing.items;
  const shown = pool.slice(0, 6);

  return (
    <section className="briefing" aria-label={reportT("changed")}>
      <div className="briefing__head">
        <h2 className="briefing__title">{reportT("changed")}</h2>
        <p className="briefing__sub">
          {reportT("sinceLast")} · {formatDate(briefing.date)}
        </p>
      </div>
      <p className="briefing__counts">
        {briefing.toward > 0 && <span className="briefing__count briefing__count--toward">{reportT("improved", { count: briefing.toward })}</span>}
        {briefing.away > 0 && <span className="briefing__count briefing__count--away">{reportT("worsened", { count: briefing.away })}</span>}
        {briefing.same > 0 && <span className="briefing__count">{reportT("steady", { count: briefing.same })}</span>}
      </p>
      <ul className="briefing__list">
        {shown.map((item) => (
          <li key={item.key}>
            <ChangeRow item={item} onTestOpen={onTestOpen} />
          </li>
        ))}
      </ul>
      {pool.length > shown.length && (
        <p className="briefing__more">{reportT("more", { count: pool.length - shown.length })}</p>
      )}
    </section>
  );
}

function ChangeRow({ item, onTestOpen }: { item: ChangeItem; onTestOpen: (key: string, name: string) => void }) {
  const arrow = item.delta !== null ? (item.delta > 0 ? "↗" : item.delta < 0 ? "↘" : "→") : item.direction === "toward" ? "↘" : item.direction === "away" ? "↗" : "→";
  const tone = item.direction === "toward" ? "toward" : item.direction === "away" ? "away" : "same";
  return (
    <div className="briefing__row">
      <button type="button" className="briefing__test" onClick={() => onTestOpen(item.key, item.name)}>
        {item.name}
      </button>
      <span className="briefing__values">
        <span className="briefing__old">{item.prevText}{item.unit ? ` ${item.unit}` : ""}</span>
        <span className={`briefing__arrow briefing__arrow--${tone}`} aria-hidden="true">{arrow}</span>
        <strong className="briefing__new">{item.currText}{item.unit ? ` ${item.unit}` : ""}</strong>
      </span>
      <FlagChip flag={item.currFlag} />
    </div>
  );
}
