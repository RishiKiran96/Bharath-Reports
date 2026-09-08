// Small shared formatting helpers for the self-hosted app slice.

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}

/** Local-calendar ISO date (YYYY-MM-DD) for `daysAgo` days before today. */
export function dateIso(daysAgo = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

/**
 * Derive a report title from its result test names (the form has no title
 * field). One result → its test name; several → "<first> + N more".
 */
export function deriveReportTitle(results: { testName: string }[]): string {
  const first = results[0]?.testName.trim();
  if (!first) return "Report";
  if (results.length === 1) return first;
  return `${first} + ${results.length - 1} more`;
}

/**
 * Lowercase, normalized searchable variants of an ISO date (YYYY-MM-DD), so a
 * query like "2026-09-06", "06/09/2026", "Sep 6" or "6 Sep 2026" all match.
 */
export function dateVariants(iso: string): string[] {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return [iso.toLowerCase()];
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = String(d.getFullYear());
  const day = String(d.getDate());
  const mon = d.toLocaleDateString("en-US", { month: "short" }).toLowerCase();
  const monFull = d.toLocaleDateString("en-US", { month: "long" }).toLowerCase();
  return [
    iso.toLowerCase(), // 2026-09-06
    `${dd}/${mm}/${yyyy}`, // 06/09/2026
    `${mon} ${day}`, // sep 6
    `${day} ${mon} ${yyyy}`, // 6 sep 2026
    `${monFull} ${day}`, // september 6
    `${day} ${monFull} ${yyyy}`, // 6 september 2026
  ];
}
