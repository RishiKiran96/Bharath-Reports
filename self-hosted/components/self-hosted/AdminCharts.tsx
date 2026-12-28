"use client";

import { useId } from "react";
import { formatChartTick, formatNumber } from "./AdminShared";

export type ChartTone = "saffron" | "green" | "navy" | "muted";

export type ChartPoint = { label: string; value: number | null };
export type ChartSeries = { name: string; tone?: ChartTone; points: ChartPoint[] };

const DEFAULT_TONES: ChartTone[] = ["saffron", "green", "navy", "muted"];

const W = 640;
const H = 230;
const PAD = { top: 18, right: 18, bottom: 40, left: 48 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * 10 ** exponent;
}

function formatTick(value: number): string {
  if (Math.abs(value) >= 100) return formatNumber(Math.round(value));
  if (Math.abs(value) >= 10) return formatNumber(Math.round(value * 10) / 10);
  return formatNumber(Math.round(value * 100) / 100);
}

function tickIndexes(count: number): number[] {
  if (count <= 1) return [0];
  if (count <= 4) return Array.from({ length: count }, (_, i) => i);
  return [0, Math.floor((count - 1) / 2), count - 1];
}

function collectLabels(series: ChartSeries[]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const s of series) {
    for (const p of s.points) {
      if (!seen.has(p.label)) {
        seen.add(p.label);
        labels.push(p.label);
      }
    }
  }
  return labels;
}

export function LineChart({
  series,
  ariaLabel,
  yMax,
  valueFormat = formatNumber,
  emptyLabel = "No data for this range.",
}: {
  series: ChartSeries[];
  ariaLabel: string;
  yMax?: number;
  valueFormat?: (value: number | null) => string;
  emptyLabel?: string;
}) {
  const titleId = useId();
  const labels = collectLabels(series);
  const maps = series.map((s) => new Map(s.points.map((p) => [p.label, p.value])));
  const numeric: number[] = [];
  for (const map of maps) {
    for (const value of map.values()) {
      if (value !== null && value !== undefined && Number.isFinite(value)) numeric.push(value);
    }
  }

  if (labels.length === 0 || numeric.length === 0) {
    return <p className="admin-empty">{emptyLabel}</p>;
  }

  const dataMax = Math.max(...numeric, 0);
  const top = yMax ?? niceMax(dataMax);
  const xOf = (index: number) =>
    labels.length === 1 ? PAD.left + PLOT_W / 2 : PAD.left + (index / (labels.length - 1)) * PLOT_W;
  const yOf = (value: number) => PAD.top + PLOT_H - (Math.max(0, Math.min(top, value)) / top) * PLOT_H;
  const yTicks = [top, top / 2, 0];
  const xTicks = tickIndexes(labels.length);

  const rows = series.map((s, si) => {
    const tone = s.tone ?? DEFAULT_TONES[si % DEFAULT_TONES.length];
    const map = maps[si];
    const segments: { x: number; y: number; label: string; value: number }[][] = [];
    let current: { x: number; y: number; label: string; value: number }[] = [];
    labels.forEach((label, index) => {
      const value = map.get(label);
      if (value === null || value === undefined || !Number.isFinite(value)) {
        if (current.length > 0) {
          segments.push(current);
          current = [];
        }
        return;
      }
      current.push({ x: xOf(index), y: yOf(value), label, value });
    });
    if (current.length > 0) segments.push(current);
    return { series: s, tone, map, segments };
  });

  return (
    <figure className="admin-chart">
      <div className="admin-chart__legend">
        {rows.map(({ series: s, tone }) => (
          <span key={s.name} className="admin-chart__legend-item">
            <span className={`admin-chart__swatch admin-chart__swatch--${tone}`} aria-hidden="true" />
            {s.name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="admin-chart__svg">
        <title id={titleId}>{ariaLabel}</title>
        {yTicks.map((tick) => {
          const y = yOf(tick);
          return (
            <g key={tick}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} className="admin-chart__grid" />
              <text x={PAD.left - 8} y={y + 4} textAnchor="end" className="admin-chart__tick">
                {formatTick(tick)}
              </text>
            </g>
          );
        })}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + PLOT_H}
          y2={PAD.top + PLOT_H}
          className="admin-chart__axis"
        />
        {xTicks.map((index, i) => (
          <text
            key={labels[index]}
            x={xOf(index)}
            y={H - PAD.bottom + 18}
            textAnchor={xTicks.length === 1 ? "middle" : i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
            className="admin-chart__tick"
          >
            {formatChartTick(labels[index])}
          </text>
        ))}
        {rows.map(({ series: s, tone, segments }) => (
          <g key={s.name} className={`admin-chart__series admin-chart__series--${tone}`}>
            {segments.map((segment, index) =>
              segment.length > 1 ? (
                <path
                  key={index}
                  d={segment
                    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                    .join(" ")}
                  className={`admin-chart__line admin-chart__line--${tone}`}
                />
              ) : null,
            )}
            {labels.length <= 120 &&
              segments.flatMap((segment) =>
                segment.map((p) => (
                  <circle
                    key={`${s.name}-${p.label}`}
                    cx={p.x}
                    cy={p.y}
                    r={labels.length > 45 ? 1.8 : 2.7}
                    className={`admin-chart__dot admin-chart__dot--${tone}`}
                  >
                    <title>{`${s.name}: ${formatChartTick(p.label)} — ${valueFormat(p.value)}`}</title>
                  </circle>
                )),
              )}
          </g>
        ))}
      </svg>
      <details className="admin-chart__data">
        <summary>Show data table</summary>
        <div className="admin-table-wrap">
          <table className="admin-table admin-table--compact">
            <caption className="admin-sr-only">{ariaLabel} data</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                {series.map((s) => (
                  <th scope="col" key={s.name}>
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label) => (
                <tr key={label}>
                  <th scope="row">{formatChartTick(label)}</th>
                  {series.map((s, si) => (
                    <td key={s.name}>{valueFormat(maps[si].get(label) ?? null)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

export function BarChart({
  points,
  ariaLabel,
  tone = "saffron",
  valueFormat = formatNumber,
  emptyLabel = "No activity for this range.",
}: {
  points: { label: string; value: number }[];
  ariaLabel: string;
  tone?: ChartTone;
  valueFormat?: (value: number | null) => string;
  emptyLabel?: string;
}) {
  const titleId = useId();
  const numeric = points.map((p) => (Number.isFinite(p.value) ? p.value : 0));
  const dataMax = Math.max(...numeric, 0);

  if (points.length === 0 || dataMax <= 0) {
    return <p className="admin-empty">{emptyLabel}</p>;
  }

  const top = niceMax(dataMax);
  const slot = PLOT_W / points.length;
  const barWidth = Math.max(2, Math.min(28, slot * 0.68));
  const yOf = (value: number) => PAD.top + PLOT_H - (Math.max(0, Math.min(top, value)) / top) * PLOT_H;
  const yTicks = [top, top / 2, 0];
  const xTicks = tickIndexes(points.length);

  return (
    <figure className="admin-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="admin-chart__svg">
        <title id={titleId}>{ariaLabel}</title>
        {yTicks.map((tick) => {
          const y = yOf(tick);
          return (
            <g key={tick}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} className="admin-chart__grid" />
              <text x={PAD.left - 8} y={y + 4} textAnchor="end" className="admin-chart__tick">
                {formatTick(tick)}
              </text>
            </g>
          );
        })}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + PLOT_H}
          y2={PAD.top + PLOT_H}
          className="admin-chart__axis"
        />
        {points.map((p, index) => {
          const value = Number.isFinite(p.value) ? Math.max(0, p.value) : 0;
          const y = yOf(value);
          const height = Math.max(0, PAD.top + PLOT_H - y);
          const x = PAD.left + index * slot + (slot - barWidth) / 2;
          return (
            <rect
              key={`${p.label}-${index}`}
              x={x}
              y={y}
              width={barWidth}
              height={height}
              rx={Math.min(3, barWidth / 2)}
              className={`admin-chart__bar admin-chart__bar--${tone}`}
            >
              <title>{`${formatChartTick(p.label)}: ${valueFormat(value)}`}</title>
            </rect>
          );
        })}
        {xTicks.map((index, i) => (
          <text
            key={`${points[index].label}-${index}`}
            x={PAD.left + index * slot + slot / 2}
            y={H - PAD.bottom + 18}
            textAnchor={xTicks.length === 1 ? "middle" : i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
            className="admin-chart__tick"
          >
            {formatChartTick(points[index].label)}
          </text>
        ))}
      </svg>
      <details className="admin-chart__data">
        <summary>Show data table</summary>
        <div className="admin-table-wrap">
          <table className="admin-table admin-table--compact">
            <caption className="admin-sr-only">{ariaLabel} data</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">Count</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, index) => (
                <tr key={`${p.label}-${index}`}>
                  <th scope="row">{formatChartTick(p.label)}</th>
                  <td>{valueFormat(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
