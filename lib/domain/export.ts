// Browser-only export serialization (VF5/7.8). Pure functions only: no server
// code, no Supabase, no browser persistence, no URL payloads. Serialization
// structure adapted from afairgiant/MediKeep@0638d50 (frontend/src/services/
// exportService.js and utils/printTemplateGenerator.jsx, Apache-2.0) and
// written against the Blue Arrow schema and no-store boundary.
import type {
  Allergy,
  BloodGroup,
  Condition,
  Medication,
  Relationship,
  Report,
  ReportResult,
  Sex,
} from "./types";

export interface ExportScope {
  /** When set, only this person is exported; otherwise the whole family. */
  personId?: string;
  includeReports: boolean;
  includeSummary: boolean;
  includeFHIR: boolean;
}

export interface ExportReport extends Report {
  results: ReportResult[];
}

export interface ExportPerson {
  id: string;
  display_name: string;
  relationship: Relationship;
  date_of_birth: string | null;
  sex: Sex | null;
  blood_group: BloodGroup | null;
  age: number | null;
  reports: ExportReport[];
  medications: Medication[];
  conditions: Condition[];
  allergies: Allergy[];
}

export interface ExportBundle {
  exportedAt: string;
  schema: "bharath-reports-export.1";
  persons: ExportPerson[];
}

export function toJson(bundle: ExportBundle): { filename: string; content: string } {
  return { filename: "bharath-reports-export.json", content: JSON.stringify(bundle, null, 2) };
}

export function toCsv(bundle: ExportBundle): { filename: string; content: string } {
  // The CSV intentionally uses a small common shape. `detail` and `notes`
  // retain fields that have no common column across record types, so this
  // human-friendly export does not silently discard source information.
  const lines = ["person_id,display_name,relationship,date_of_birth,sex,blood_group,record_type,record_title,record_date,detail,notes"];
  const push = (values: Array<string | null | undefined>) => {
    lines.push(values.map((value) => escapeCsv(value ?? "")).join(","));
  };
  const personColumns = (person: ExportPerson) => [
    person.id,
    person.display_name,
    person.relationship,
    person.date_of_birth ?? "",
    person.sex ?? "",
    person.blood_group ?? "",
  ];

  for (const person of bundle.persons) {
    for (const r of person.reports) {
      push([
        ...personColumns(person),
        "report",
        r.title,
        r.report_date,
        r.lab_name ? `Lab: ${r.lab_name}` : "",
        r.notes ?? "",
      ]);
      for (const res of r.results ?? []) {
        push([
          ...personColumns(person),
          "result",
          `${r.title} > ${res.test_name}`,
          r.report_date,
          [res.result_value, res.unit, res.reference_range, res.flag].filter(Boolean).join(" "),
          "",
        ]);
      }
    }
    for (const m of person.medications) {
      push([
        ...personColumns(person),
        "medication",
        m.name,
        m.started_on ?? "",
        [
          m.dosage,
          m.frequency,
          `Status: ${m.active ? "active" : "inactive"}`,
          m.ended_on ? `Ended: ${m.ended_on}` : "",
        ].filter(Boolean).join("; "),
        m.notes ?? "",
      ]);
    }
    for (const c of person.conditions) {
      push([
        ...personColumns(person),
        "condition",
        c.name,
        c.diagnosed_on ?? "",
        `Status: ${c.status}`,
        c.notes ?? "",
      ]);
    }
    for (const a of person.allergies) {
      push([
        ...personColumns(person),
        "allergy",
        a.allergen,
        a.noted_on ?? "",
        [a.reaction ? `Reaction: ${a.reaction}` : "", a.severity ? `Severity: ${a.severity}` : ""]
          .filter(Boolean)
          .join("; "),
        a.notes ?? "",
      ]);
    }
  }
  // UTF-8 BOM helps spreadsheet applications correctly recognize Telugu and
  // Kannada text. CRLF is the interoperable CSV row delimiter.
  return { filename: "bharath-reports-export.csv", content: `\uFEFF${lines.join("\r\n")}` };
}

export function escapeCsv(value: string): string {
  // Spreadsheet apps can execute a cell beginning with a formula sigil. Prefix
  // a literal apostrophe before CSV quoting so exported user text stays text.
  // All leading whitespace is considered because spreadsheet parsers may trim
  // it before deciding whether the cell is a formula.
  const safeValue = /^[\s\u00a0]*[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safeValue)) return `"${safeValue.replace(/"/g, '""')}"`;
  return safeValue;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Standalone printable HTML document for the export. In-memory only: the
 * browser opens it and prints; nothing is written to disk or browser storage.
 */
export function buildPrintHtml(bundle: ExportBundle, language = "en"): string {
  const sections = bundle.persons.map((person) => {
    const rows: string[] = [];
    rows.push(`<h2>${escapeHtml(person.display_name)}</h2>`);
    const meta = [
      escapeHtml(person.relationship),
      person.date_of_birth ? `DOB ${escapeHtml(person.date_of_birth)}` : "",
      person.age != null ? `Age ${escapeHtml(String(person.age))}` : "",
      person.sex ? escapeHtml(person.sex) : "",
      person.blood_group ? `Blood group ${escapeHtml(person.blood_group)}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    if (meta) rows.push(`<p class="meta">${meta}</p>`);

    if (person.reports.length > 0) {
      rows.push(`<h3>Reports</h3>`);
      for (const report of person.reports) {
        rows.push(`<h4>${escapeHtml(report.title)}</h4>`);
        if (report.report_date) rows.push(`<p class="meta">${escapeHtml(report.report_date)}${report.lab_name ? ` · ${escapeHtml(report.lab_name)}` : ""}</p>`);
        if (report.notes) rows.push(`<p>${escapeHtml(report.notes)}</p>`);
        if (report.results.length > 0) {
          rows.push("<table><thead><tr><th>Test</th><th>Result</th><th>Reference</th><th>Flag</th></tr></thead><tbody>");
          for (const res of report.results) {
            rows.push(
              `<tr><td>${escapeHtml(res.test_name)}</td><td>${escapeHtml(res.result_value)}${res.unit ? ` ${escapeHtml(res.unit)}` : ""}</td><td>${escapeHtml(res.reference_range ?? "")}</td><td>${escapeHtml(res.flag ?? "")}</td></tr>`
            );
          }
          rows.push("</tbody></table>");
        }
      }
    }

    if (person.medications.length > 0) {
      rows.push(`<h3>Medications</h3><ul>`);
      for (const m of person.medications) {
        rows.push(`<li><strong>${escapeHtml(m.name)}</strong>${m.dosage ? ` — ${escapeHtml(m.dosage)}` : ""}${m.frequency ? `, ${escapeHtml(m.frequency)}` : ""}${m.started_on ? ` (since ${escapeHtml(m.started_on)})` : ""}${m.ended_on ? ` (ended ${escapeHtml(m.ended_on)})` : ""}${m.active ? "" : " (inactive)"}${m.notes ? `<br><span class="meta">${escapeHtml(m.notes)}</span>` : ""}</li>`);
      }
      rows.push("</ul>");
    }

    if (person.conditions.length > 0) {
      rows.push(`<h3>Conditions</h3><ul>`);
      for (const c of person.conditions) {
        rows.push(`<li><strong>${escapeHtml(c.name)}</strong> (${escapeHtml(c.status)})${c.diagnosed_on ? ` — since ${escapeHtml(c.diagnosed_on)}` : ""}${c.notes ? `<br><span class="meta">${escapeHtml(c.notes)}</span>` : ""}</li>`);
      }
      rows.push("</ul>");
    }

    if (person.allergies.length > 0) {
      rows.push(`<h3>Allergies</h3><ul>`);
      for (const a of person.allergies) {
        rows.push(`<li><strong>${escapeHtml(a.allergen)}</strong>${a.reaction ? ` — ${escapeHtml(a.reaction)}` : ""}${a.severity ? ` (${escapeHtml(a.severity)})` : ""}${a.noted_on ? ` (noted ${escapeHtml(a.noted_on)})` : ""}${a.notes ? `<br><span class="meta">${escapeHtml(a.notes)}</span>` : ""}</li>`);
      }
      rows.push("</ul>");
    }

    return rows.join("\n");
  });

  return `<!doctype html>
<html lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8" />
<title>Bharath Reports — Export</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #1e1424; margin: 24px; }
  h1 { font-size: 20px; }
  h2 { font-size: 17px; margin-top: 24px; border-bottom: 1px solid #e8dfe4; padding-bottom: 4px; }
  h3 { font-size: 14px; margin-top: 16px; text-transform: uppercase; color: #4a2b5c; }
  h4 { font-size: 13px; margin-bottom: 2px; }
  .meta { color: #6f5b78; font-size: 12px; margin: 2px 0 8px; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0 16px; }
  th, td { border: 1px solid #d8ccd8; padding: 6px 8px; text-align: left; font-size: 12px; }
  th { background: #f3ecf4; }
  ul { margin: 4px 0 12px; padding-left: 20px; font-size: 13px; }
  footer { margin-top: 24px; font-size: 11px; color: #8a7a90; }
</style>
</head>
<body>
<h1>Bharath Reports export</h1>
<p class="meta">Exported ${escapeHtml(new Date(bundle.exportedAt).toLocaleString())}</p>
${sections.join("\n")}
<footer>Generated by Bharath Reports in your browser. No data was stored or uploaded.</footer>
</body>
</html>`;
}