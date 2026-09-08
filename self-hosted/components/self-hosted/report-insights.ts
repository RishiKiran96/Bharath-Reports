"use client";

// WAVE-10 report insights — pure logic, no API changes, no interpretation.
// Everything here is arithmetic on values the labs themselves printed
// (reference ranges come from the report, never guessed). Flags describe
// position relative to the PRINTED range only — never a diagnosis.

import { closestCatalog, type CatalogTest } from "@/lib/data/tests-catalog";
import type { Report } from "@/lib/api/client";

export type RangeFlag = "high" | "low" | "normal";

export type ParsedRange = { low: number | null; high: number | null };

/** First number in a free-text value like "13.2", "1,240", "72 mg/dL". */
export function parseValue(text: string): number | null {
  const cleaned = text.replace(/,/g, "");
  const m = cleaned.match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Parse a printed reference range: "70 - 99", "70–99", "< 100", "≤ 100",
 * "> 40", "≥ 40", "Up to 200". Returns null when nothing usable is printed.
 */
export function parseRange(text: string): ParsedRange | null {
  if (!text) return null;
  const t = text.replace(/,/g, "").trim();
  const span = t.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|—|to|TO)\s*(-?\d+(?:\.\d+)?)/);
  if (span) {
    const low = Number(span[1]);
    const high = Number(span[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && low <= high) return { low, high };
  }
  const max = t.match(/(?:<|≤|<=|up to|Up to|Upto|less than|Less than)\s*(-?\d+(?:\.\d+)?)/);
  if (max) return { low: null, high: Number(max[1]) };
  const min = t.match(/(?:>|≥|>=|above|Above|at least|At least|more than|More than)\s*(-?\d+(?:\.\d+)?)/);
  if (min) return { low: Number(min[1]), high: null };
  return null;
}

/** Position of a value relative to the printed range — arithmetic only. */
export function flagOf(value: number | null, range: ParsedRange | null): RangeFlag | null {
  if (value === null || !range) return null;
  if (range.high !== null && value > range.high) return "high";
  if (range.low !== null && value < range.low) return "low";
  return "normal";
}

/** Group key for a test: catalog id when the name matches, else normalized text. */
export function testKeyOf(testName: string): string {
  const trimmed = testName.trim();
  const catalog = closestCatalog(trimmed);
  return catalog ? catalog.id : trimmed.toLowerCase().replace(/\s+/g, " ");
}

export function catalogFor(testName: string): CatalogTest | undefined {
  return closestCatalog(testName.trim());
}
export type HistoryEntry = {
  reportId: string;
  reportTitle: string;
  date: string;
  valueText: string;
  valueNum: number | null;
  unit: string | null;
  range: ParsedRange | null;
  rangeText: string | null;
  flag: RangeFlag | null;
};

export type TestHistory = {
  key: string;
  name: string;
  unit: string | null;
  entries: HistoryEntry[]; // newest first
};

/**
 * Test-centric history across all loaded reports of one person. Entries keep
 * the exact printed unit/range of each visit — never merged or normalized.
 */
export function buildTestHistories(reports: Report[]): Map<string, TestHistory> {
  const map = new Map<string, TestHistory>();
  const ordered = [...reports].sort(
    (a, b) => b.reportDate.localeCompare(a.reportDate) || b.createdAt.localeCompare(a.createdAt),
  );
  for (const r of ordered) {
    for (const res of r.results) {
      const key = testKeyOf(res.testName);
      if (!key) continue;
      const valueNum = parseValue(res.value);
      const range = res.referenceRange ? parseRange(res.referenceRange) : null;
      const entry: HistoryEntry = {
        reportId: r.id,
        reportTitle: r.title,
        date: r.reportDate,
        valueText: res.value,
        valueNum,
        unit: res.unit ?? null,
        range,
        rangeText: res.referenceRange ?? null,
        flag: flagOf(valueNum, range),
      };
      const existing = map.get(key);
      if (existing) existing.entries.push(entry);
      else map.set(key, { key, name: res.testName.trim(), unit: res.unit ?? null, entries: [entry] });
    }
  }
  return map;
}

export type ChangeItem = {
  key: string;
  name: string;
  date: string;
  unit: string | null;
  prevText: string;
  currText: string;
  delta: number | null;
  prevFlag: RangeFlag | null;
  currFlag: RangeFlag | null;
  direction: "toward" | "away" | "same";
};

export type Briefing = {
  date: string;
  title: string;
  items: ChangeItem[];
  toward: number;
  away: number;
  same: number;
};

const RANK: Record<RangeFlag, number> = { low: 0, normal: 1, high: 2 };

/** Latest vs previous comparable values per test. Arithmetic, no advice. */
export function changeBriefing(reports: Report[]): Briefing | null {
  const ordered = [...reports].sort(
    (a, b) => b.reportDate.localeCompare(a.reportDate) || b.createdAt.localeCompare(a.createdAt),
  );
  if (ordered.length < 2) return null;
  const latest = ordered[0];
  const histories = buildTestHistories(reports);
  const items: ChangeItem[] = [];
  // Latest report's results, compared with the most recent PRIOR value of the
  // same test (from any earlier report).
  for (const res of latest.results) {
    const key = testKeyOf(res.testName);
    const history = histories.get(key);
    if (!history) continue;
    const prior = history.entries.find((e) => e.reportId !== latest.id);
    if (!prior) continue;
    const currNum = parseValue(res.value);
    const prevNum = prior.valueNum;
    const prevFlag = prior.flag;
    const currFlag = flagOf(currNum, res.referenceRange ? parseRange(res.referenceRange) : null);
    let direction: ChangeItem["direction"] = "same";
    if (prevFlag && currFlag && prevFlag !== currFlag) {
      direction = Math.abs(RANK[currFlag] - 1) < Math.abs(RANK[prevFlag] - 1) ? "toward" : "away";
    } else if (prevNum !== null && currNum !== null && prevNum !== currNum && prevFlag && currFlag) {
      // Same flag (e.g. high→high): did the number move toward the range edge?
      const range = res.referenceRange ? parseRange(res.referenceRange) : null;
      if (range) {
        const edge = (flag: RangeFlag, low: number | null, high: number | null) =>
          flag === "high" ? (high ?? low ?? 0) : flag === "low" ? (low ?? high ?? 0) : null;
        const target = edge(currFlag, range.low, range.high);
        if (target !== null) {
          const before = Math.abs(prevNum - target);
          const after = Math.abs(currNum - target);
          if (after < before) direction = "toward";
          else if (after > before) direction = "away";
        }
      }
    }
    items.push({
      key,
      name: res.testName.trim(),
      date: prior.date,
      unit: res.unit ?? prior.unit ?? null,
      prevText: prior.valueText,
      currText: res.value,
      delta: prevNum !== null && currNum !== null ? Number((currNum - prevNum).toFixed(2)) : null,
      prevFlag,
      currFlag,
      direction,
    });
  }
  if (items.length === 0) return null;
  return {
    date: latest.reportDate,
    title: latest.title,
    items,
    toward: items.filter((i) => i.direction === "toward").length,
    away: items.filter((i) => i.direction === "away").length,
    same: items.filter((i) => i.direction === "same").length,
  };
}
