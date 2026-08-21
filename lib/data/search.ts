// Authed search (VF2/7.5). Only the current user's authorized people are ever
// queried; results never place medical terms in URLs (in-memory only).
import { listPersons } from "./persons";
import { listReports } from "./reports";
import { listMedications, listConditions, listAllergies } from "./health";

export interface ReportSearchHit {
  type: "report";
  id: string;
  personId: string;
  personName: string;
  title: string;
  date: string | null;
}

export interface HealthSearchHit {
  type: "medication" | "condition" | "allergy";
  id: string;
  personId: string;
  personName: string;
  title: string;
  date: string | null;
}

export type SearchHit = ReportSearchHit | HealthSearchHit;

function includesCI(haystack: string | null | undefined, needle: string): boolean {
  return (haystack ?? "").toLowerCase().includes(needle.toLowerCase());
}

export async function searchAuthorizedData(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const persons = await listPersons();
  const hits: SearchHit[] = [];

  for (const person of persons) {
    const personNameMatches = includesCI(person.display_name, q);

    const [reports, medications, conditions, allergies] = await Promise.all([
      listReports(person.id),
      listMedications(person.id),
      listConditions(person.id),
      listAllergies(person.id),
    ]);

    for (const r of reports) {
      if (personNameMatches || includesCI(r.title, q) || includesCI(r.lab_name, q)) {
        hits.push({
          type: "report",
          id: r.id,
          personId: person.id,
          personName: person.display_name,
          title: r.title,
          date: r.report_date,
        });
      }
    }
    for (const m of medications) {
      if (personNameMatches || includesCI(m.name, q) || includesCI(m.dosage, q)) {
        hits.push({ type: "medication", id: m.id, personId: person.id, personName: person.display_name, title: m.name, date: m.started_on });
      }
    }
    for (const c of conditions) {
      if (personNameMatches || includesCI(c.name, q)) {
        hits.push({ type: "condition", id: c.id, personId: person.id, personName: person.display_name, title: c.name, date: c.diagnosed_on });
      }
    }
    for (const a of allergies) {
      if (personNameMatches || includesCI(a.allergen, q) || includesCI(a.reaction, q)) {
        hits.push({ type: "allergy", id: a.id, personId: person.id, personName: person.display_name, title: a.allergen, date: a.noted_on });
      }
    }
  }

  // Family-scoped and deterministic: sort by person then recency, no global
  // cross-tenant leakage beyond what RLS already exposes to this user.
  return hits.sort((x, y) => {
    const byName = x.personName.localeCompare(y.personName);
    if (byName !== 0) return byName;
    return String(y.date ?? "").localeCompare(String(x.date ?? ""));
  });
}
