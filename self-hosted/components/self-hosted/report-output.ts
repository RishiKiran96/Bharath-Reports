"use client";

// WAVE-10 output tools, fully client-side:
//  - openReportBook(): printable "report book" window (browser print → PDF).
//    No library, no server round-trip; HTML written into a blank popup whose
//    CSP inherits style-src 'unsafe-inline' from the app, so inline <style> works.
//  - shareReportCard(): one-report PNG card drawn on <canvas>, shared via the
//    Web Share API when available, otherwise downloaded.
// Brand colours mirror app/globals.css tokens (canvas needs concrete values).

import type { Report } from "@/lib/api/client";
import { reportT } from "@/lib/i18n/reports";
import { formatDate } from "./format";
import { parseRange, parseValue, flagOf, type RangeFlag } from "./report-insights";

const INK = "#1f0a0d";
const MUTED = "#5d494e";
const RULE = "#c4b9bc";
const PAPER = "#faf8fa";
const PALE = "#f1ecee";
const ACCENT = "#a14a3c";

function rowFlag(res: Report["results"][number]): RangeFlag | null {
  if (!res.referenceRange) return null;
  return flagOf(parseValue(res.value), parseRange(res.referenceRange));
}

export function openReportBook(reports: Report[], personName: string) {
  const ordered = [...reports].sort(
    (a, b) => a.reportDate.localeCompare(b.reportDate) || a.createdAt.localeCompare(b.createdAt),
  );
  const win = window.open("", "_blank");
  if (!win) return false;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sections = ordered.map((r) => {
    const rows = r.results
      .map((res) => {
        const flag = rowFlag(res);
        const mark = flag && flag !== "normal" ? ` <span class="flag">${esc(flag === "high" ? reportT("high") : reportT("low"))}</span>` : "";
        return `<tr><td>${esc(res.testName)}</td><td class="v">${esc(res.value)}${res.unit ? ` <small>${esc(res.unit)}</small>` : ""}${mark}</td><td class="r">${esc(res.referenceRange ?? "—")}</td></tr>`;
      })
      .join("");
    return `<section class="report"><header><h2>${esc(r.title)}</h2><p>${formatDate(r.reportDate)}${r.labName ? ` · ${esc(r.labName)}` : ""}</p></header><table><thead><tr><th>${esc(reportT("test"))}</th><th>${esc(reportT("result"))}</th><th>${esc(reportT("ref"))}</th></tr></thead><tbody>${rows}</tbody></table>${r.notes ? `<p class="notes">${esc(reportT("notes"))}: ${esc(r.notes)}</p>` : ""}</section>`;
  });
  win.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Bharath Reports — ${esc(personName)}</title><style>
  body{font-family:'Segoe UI',system-ui,sans-serif;color:${INK};background:${PAPER};margin:24px auto;max-width:760px;padding:0 16px}
  h1{font-size:22px;margin:0} h2{font-size:15px;margin:0 0 2px}
  .head{border-bottom:2px solid ${INK};padding-bottom:10px;margin-bottom:18px;display:flex;justify-content:space-between;align-items:baseline;gap:12px}
  .head p{margin:2px 0 0;color:${MUTED};font-size:12px}
  .report{margin:0 0 20px;page-break-inside:avoid}
  .report header p{margin:0;color:${MUTED};font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px;background:#fff}
  th,td{text-align:left;padding:6px 8px;border-bottom:1px solid ${RULE}}
  th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:${MUTED};background:${PALE}}
  td.v{font-weight:700;white-space:nowrap} td.r{color:${MUTED};white-space:nowrap} small{font-weight:500;color:${MUTED}}
  .flag{display:inline-block;margin-left:6px;padding:0 6px;border:1px solid ${ACCENT};border-radius:999px;color:${ACCENT};font-size:10px;font-weight:700;text-transform:uppercase}
  .notes{font-size:12px;color:${MUTED};margin:6px 0 0}
  .foot{border-top:1px solid ${RULE};margin-top:26px;padding-top:8px;color:${MUTED};font-size:11px}
  @media print{body{margin:0}} </style></head><body>
  <div class="head"><div><h1>Bharath Reports</h1><p>${esc(personName)}</p></div><p>${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p></div>
  ${sections.join("")}
  <p class="foot">${reportT("bookFoot")}</p>
  </body></html>`);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

export async function shareReportCard(report: Report, personName: string): Promise<boolean> {
  // Report cards are report-level exports, so include every stored result.
  // The API bounds report size; silently slicing here could drop results from
  // a mixed report, including care readings hidden from the reports list.
  const rows = report.results;
  const W = 720;
  const rowH = 64;
  const H = 240 + rows.length * rowH + 150;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // Header
  ctx.fillStyle = INK;
  ctx.font = "700 34px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("Bharath Reports", 40, 72);
  ctx.fillStyle = MUTED;
  ctx.font = "600 22px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(personName, 40, 108);
  ctx.font = "400 20px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(formatDate(report.reportDate) + (report.labName ? ` · ${report.labName}` : ""), 40, 138);
  ctx.fillStyle = INK;
  ctx.font = "700 26px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(report.title.slice(0, 44), 40, 190);
  // Table rules
  let y = 220;
  ctx.strokeStyle = RULE;
  ctx.beginPath();
  ctx.moveTo(40, y);
  ctx.lineTo(W - 40, y);
  ctx.stroke();
  // Shrink-to-fit text by measured width (ellipsis) so long names/values
  // never run under the next column or off the canvas.
  const fitText = (text: string, maxWidth: number): string => {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let lo = 1, hi = text.length, cut = 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (ctx.measureText(text.slice(0, mid) + "…").width <= maxWidth) { cut = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return text.slice(0, cut) + "…";
  };
  for (const res of rows) {
    y += rowH;
    ctx.fillStyle = INK;
    ctx.font = "400 21px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(fitText(res.testName, W - 180), 40, y - 18);
    ctx.font = "700 27px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(fitText(`${res.value}${res.unit ? ` ${res.unit}` : ""}`, 245), 40, y + 14);
    ctx.fillStyle = MUTED;
    ctx.font = "400 17px 'Segoe UI', system-ui, sans-serif";
    const range = res.referenceRange ? reportT("ref") + ": " + res.referenceRange : "";
    ctx.fillText(fitText(range, W - 340), 300, y + 14);
    const flag = rowFlag(res);
    if (flag && flag !== "normal") {
      const label = flag === "high" ? reportT("high") : reportT("low");
      ctx.fillStyle = ACCENT;
      ctx.font = "700 17px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(label.toUpperCase(), W - 40 - ctx.measureText(label.toUpperCase()).width, y - 18);
    }
    ctx.strokeStyle = RULE;
    ctx.beginPath();
    ctx.moveTo(40, y + 30);
    ctx.lineTo(W - 40, y + 30);
    ctx.stroke();
  }
  if (report.results.length > rows.length) {
    y += 44;
    ctx.fillStyle = MUTED;
    ctx.font = "400 18px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(reportT("more", { count: report.results.length - rows.length }), 40, y);
  }
  // Footer
  ctx.fillStyle = PALE;
  ctx.fillRect(0, H - 70, W, 70);
  ctx.fillStyle = MUTED;
  ctx.font = "400 17px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(reportT("bookFoot"), 40, H - 32);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return false;
  const file = new File([blob], `bharath-reports-${report.reportDate}.png`, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: report.title });
      return true;
    } catch (e) {
      // User dismissed the share sheet: that is completion, not a failure —
      // do not also force a download on them.
      if (e instanceof DOMException && e.name === "AbortError") return true;
      /* other share failures → fall through to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
