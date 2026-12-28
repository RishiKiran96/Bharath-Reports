"use client";

// WAVE-9 care trend chart: functional SVG line/scatter chart with real axes.
// - X positions come from the readings' true original dates (+ stored times
//   for same-day ordering), not from list index alone.
// - Labelled axes with values and dates, per-point dots with <title> detail
//   (including time), optional legend for multi-series (BP systolic/diastolic
//   share the same value axis in mmHg).
// - Single-point readings render as a centred dot; empty ranges render the
//   empty note. Equal-valued series are centred, never clipped.
// - No reference bands, no diagnostic flags — observation only.

import { useId } from "react";
import "./care.css";
import { careT } from "@/lib/i18n/care";
import { formatDate } from "./format";

export type TrendChartPoint = {
  date: string; // ISO date (true x position basis)
  time: string | null; // explicit HH:mm when stored
  value: number;
};

export type TrendChartSeries = {
  name: string;
  points: TrendChartPoint[];
  /** CSS colour class variant. */
  tone?: "ink" | "mauve";
};

/** Order key so same-day readings sort by stored time; untimed last. */
function pointKey(p: TrendChartPoint): string {
  return `${p.date}T${p.time ?? "~"}`;
}

function fmtValue(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2)));
}

type XY = { x: number; y: number; p: TrendChartPoint };

const W = 320;
const H = 170;
const PAD = { top: 23, right: 16, bottom: 34, left: 38 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

export default function TrendChart({
  series,
  unit,
  ariaLabel,
}: {
  series: TrendChartSeries[];
  unit: string;
  ariaLabel: string;
}) {
  const titleId = useId();
  const all = series.flatMap((s) => s.points);
  const nonEmpty = series.filter((s) => s.points.length > 0);

  if (all.length === 0) {
    return <p className="care-chart__empty">{careT("care.chart.empty")}</p>;
  }

  // Actual elapsed time on the x axis. Untimed historical reports are placed
  // at the date boundary without claiming a recorded measurement time.
  const keys = [...new Set(all.map(pointKey))].sort();
  const timeForKey=(key:string)=>Date.parse(key.replace("~","00:00")+":00Z");
  const first=Math.min(...keys.map(timeForKey));
  const last=Math.max(...keys.map(timeForKey));
  const xForKey = new Map<string, number>();
  keys.forEach(k=>xForKey.set(k,first===last?PAD.left+PLOT_W/2:PAD.left+(timeForKey(k)-first)/(last-first)*PLOT_W));

  // Y domain with padding; equal values get ±1 headroom so the point/line is
  // centred, not clipped.
  const values = all.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  } else {
    const span = max - min;
    min -= span * 0.1;
    max += span * 0.1;
  }
  const yOf = (v: number) => PAD.top + PLOT_H - ((v - min) / (max - min)) * PLOT_H;

  const yTicks = [max, (min + max) / 2, min].map((v) => ({ v, y: yOf(v) }));
  const chronological=[...keys].sort((a,b)=>timeForKey(a)-timeForKey(b));
  const labelKeys=chronological.length===1?[chronological[0]]:[chronological[0],chronological[chronological.length-1]];
  const sameDay=chronological[0].slice(0,10)===chronological[chronological.length-1].slice(0,10);

  return (
    <figure className="care-chart">
      <svg
        className={`care-chart__svg${nonEmpty.length > 1 ? " care-chart__svg--multi" : ""}`}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>{ariaLabel}</title>
        {/* gridlines + y tick labels */}
        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={PAD.left} x2={W - PAD.right} y1={t.y} y2={t.y} className="care-chart__grid" />
            <text x={PAD.left - 6} y={t.y + 4} className="care-chart__tick care-chart__tick--y" textAnchor="end">
              {fmtValue(t.v)}
            </text>
          </g>
        ))}
        {/* x axis */}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + PLOT_H}
          y2={PAD.top + PLOT_H}
          className="care-chart__axis"
        />
        {labelKeys.map((key,i) => (
          <text
            key={key}
            x={xForKey.get(key)}
            y={H - PAD.bottom + 16}
            className="care-chart__tick care-chart__tick--x"
            textAnchor={labelKeys.length===1?"middle":i===0?"start":"end"}
          >
            {sameDay&&!key.endsWith("~")?key.slice(11,16):formatDate(key.slice(0,10))}
          </text>
        ))}
        {/* series lines + dots */}
        {nonEmpty.map((s, si) => {
          const pts: XY[] = s.points
            .map((p) => ({ p, x: xForKey.get(pointKey(p))! }))
            .sort((a, b) => a.x - b.x)
            .map((o) => ({ ...o, y: yOf(o.p.value) }));
          const tone = s.tone ?? (si === 0 ? "ink" : "mauve");
          return (
            <g key={s.name} className={`care-chart__series care-chart__series--${tone}`}>
              {pts.length > 1 && (
                <polyline
                  className="care-chart__line"
                  points={pts.map((o) => `${o.x.toFixed(1)},${o.y.toFixed(1)}`).join(" ")}
                />
              )}
              {pts.map((o, i) => {
                const when = o.p.time ? `${formatDate(o.p.date)} ${o.p.time}` : formatDate(o.p.date);
                return (
                  <circle key={i} className="care-chart__dot" cx={o.x} cy={o.y} r={3}>
                    <title>
                      {careT("care.chart.pointTooltip", {
                        date: when,
                        time: o.p.time ?? "",
                        value: fmtValue(o.p.value),
                        unit,
                      })}
                    </title>
                  </circle>
                );
              })}
            </g>
          );
        })}
        {/* axis titles */}
        <text x={PAD.left - 6} y={10} className="care-chart__tick care-chart__tick--y" textAnchor="end">
          {unit}
        </text>
      </svg>
      {sameDay&&<figcaption className="care-chart__hint">{formatDate(chronological[0].slice(0,10))}</figcaption>}
      {keys.length === 1 && <p className="care-chart__hint">{careT("care.chart.single")}</p>}
      {nonEmpty.length > 1 && (
        <figcaption className="care-chart__legend">
          {nonEmpty.map((s) => (
            <span key={s.name} className={`care-chart__legend-item care-chart__legend-item--${s.tone ?? (s === nonEmpty[0] ? "ink" : "mauve")}`}>
              {s.name}
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
