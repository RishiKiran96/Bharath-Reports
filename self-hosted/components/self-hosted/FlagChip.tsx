"use client";

// WAVE-10 shared flag chip + label. Flag text is positional ("High"/"Low"
// relative to the printed lab range) — never an interpretation.

import { reportT } from "@/lib/i18n/reports";

export function flagLabel(flag: "high" | "low" | "normal"): string {
  return reportT(flag === "high" ? "high" : flag === "low" ? "low" : "inRange");
}

export default function FlagChip({ flag }: { flag: "high" | "low" | "normal" | null }) {
  if (!flag) return null;
  return <span className={`chip-flag chip-flag--${flag}`}>{flagLabel(flag)}</span>;
}
