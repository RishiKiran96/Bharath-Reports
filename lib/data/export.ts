// Browser-only export/print data assembly (VF5/7.8). This module fetches the
// selected person(s) through the typed RLS-gated browser repositories and
// returns a serializable ExportBundle. Serialization (JSON/CSV/print HTML)
// lives in lib/domain/export.ts; FHIR mapping lives in lib/fhir/export.ts.
// Everything runs in the browser — no Vercel server path, no browser
// persistence, no URL payload. Payloads never touch URLs, logs, or caches.
import { listPersons, ageFromDob } from "./persons";
import { listReports, getReportWithResults, type ReportWithResults } from "./reports";
import { listMedications, listConditions, listAllergies } from "./health";
import type { ExportBundle, ExportScope } from "@/lib/domain/export";

export type { ExportBundle, ExportScope } from "@/lib/domain/export";

export async function buildExportBundle(scope: ExportScope): Promise<ExportBundle> {
  const persons = await listPersons();
  const included = scope.personId ? persons.filter((p) => p.id === scope.personId) : persons;

  const bundle: ExportBundle = {
    exportedAt: new Date().toISOString(),
    schema: "bharath-reports-export.1",
    persons: [],
  };

  for (const person of included) {
    const reports = scope.includeReports
      ? await Promise.all((await listReports(person.id)).map((r) => getReportWithResults(r.id)))
      : [];
    // A report that was listed but cannot be fetched is an authorization or
    // consistency change, not an empty report. Fail rather than silently
    // exporting an incomplete medical record.
    if (reports.some((report) => report === null)) {
      throw new Error("Export data changed while preparing the report bundle");
    }
    bundle.persons.push({
      id: person.id,
      display_name: person.display_name,
      relationship: person.relationship,
      date_of_birth: person.date_of_birth,
      sex: person.sex,
      blood_group: person.blood_group,
      age: ageFromDob(person.date_of_birth),
      reports: reports as ReportWithResults[],
      medications: scope.includeSummary ? await listMedications(person.id) : [],
      conditions: scope.includeSummary ? await listConditions(person.id) : [],
      allergies: scope.includeSummary ? await listAllergies(person.id) : [],
    });
  }
  return bundle;
}

/** Browser download helper (Blob; no server involvement, no persistence). */
export function downloadText(filename: string, content: string, mime = "text/plain"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Some browsers begin a Blob download on a later task. Revoke shortly after
  // the click rather than synchronously, while still avoiding retained URLs.
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}