"use client";

// WAVE-10 test history panel: one test across all reports — stats, trend
// chart (reuses the WAVE-9 TrendChart), full value list. Tap any row to
// jump to the source report. Observation only — flags are relative to the
// printed lab range, never advice.

import TrendChart from "./TrendChart";
import { reportT } from "@/lib/i18n/reports";
import { formatDate } from "./format";
import { flagLabel } from "./FlagChip";
import type { TestHistory } from "./report-insights";

export default function TestHistoryPanel({
  history,
  onOpenReport,
  pinned,
  onTogglePin,
}: {
  history: TestHistory;
  onOpenReport: (reportId: string) => void;
  pinned?: boolean;
  onTogglePin?: () => void;
}) {
  const entries = history.entries; // newest first already
  const numeric = entries.filter((e) => e.valueNum !== null);
  const values = numeric.map((e) => e.valueNum as number);
  const stats = {
    latest: entries[0] ?? null,
    lowest: values.length ? Math.min(...values) : null,
    highest: values.length ? Math.max(...values) : null,
    firstDate: entries.length ? entries[entries.length - 1].date : null,
  };
  const unit = history.unit ?? "";

  return (
    <div className="test-history">
      <p className="test-history__sub">
        {onTogglePin && (
          <button type="button" className="test-history__pin" aria-pressed={!!pinned} onClick={onTogglePin}>
            {pinned ? reportT("unpin") : reportT("pin")}
          </button>
        )}
        {reportT("entries", { count: entries.length })}
        {stats.firstDate ? <span> · {reportT("firstOn")} {formatDate(stats.firstDate)}</span> : null}
      </p>

      {numeric.length >= 2 && (
        <TrendChart
          unit={unit}
          ariaLabel={`${history.name} ${reportT("testHistory")}`}
          series={[
            {
              name: history.name,
              points: [...numeric]
                .reverse()
                .map((e) => ({ date: e.date, time: e.time, value: e.valueNum as number })),
            },
          ]}
        />
      )}

      <dl className="test-history__stats">
        <div><dt>{reportT("latest")}</dt><dd>{stats.latest ? `${stats.latest.valueText}${unit ? ` ${unit}` : ""}` : "—"}</dd></div>
        <div><dt>{reportT("lowest")}</dt><dd>{stats.lowest !== null ? String(stats.lowest) : "—"}</dd></div>
        <div><dt>{reportT("highest")}</dt><dd>{stats.highest !== null ? String(stats.highest) : "—"}</dd></div>
      </dl>

      <table className="test-history__table">
        <thead>
          <tr><th scope="col">{reportT("date")}</th><th scope="col">{reportT("result")}</th><th scope="col">{reportT("ref")}</th><th scope="col"><span className="visually-hidden">{reportT("showReport")}</span></th></tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={`${e.reportId}-${i}`}>
              <td>{formatDate(e.date)}</td>
              <td>
                <strong>{e.valueText}</strong>
                {e.unit ? <small> {e.unit}</small> : null}
                {e.flag && e.flag !== "normal" ? <FlagInline flag={e.flag} /> : null}
              </td>
              <td className="test-history__range">{e.rangeText ?? "—"}</td>
              <td>
                <button type="button" className="test-history__open" aria-label={`${reportT("showReport")}: ${e.valueText}${e.unit ? ` ${e.unit}` : ""}, ${formatDate(e.date)}`} onClick={() => onOpenReport(e.reportId)}>
                  {reportT("showReport")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FlagInline({ flag }: { flag: "high" | "low" }) {
  return <span className={`chip-flag chip-flag--${flag}`}>{flagLabel(flag)}</span>;
}
