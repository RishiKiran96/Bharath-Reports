// Person timeline composition (VF2). Pulls reports/medications/conditions/
// allergies for a person and merges them into a single chronological feed.
// All reads go through RLS-scoped repository queries.
import { listReports } from "./reports";
import { listMedications, listConditions, listAllergies } from "./health";

export type TimelineKind = "report" | "medication" | "condition" | "allergy";

export interface TimelineItem {
  key: string;
  kind: TimelineKind;
  /** Canonical display date (report_date / started_on / diagnosed_on / noted_on). */
  date: string | null;
  title: string;
  subtitle: string | null;
  /** Repository payload for deep links / detail. */
  payload: Record<string, unknown>;
  createdAt?: string;
}

/** Merge a person's health records into one reverse-chronological timeline. */
export async function buildTimeline(personId: string): Promise<TimelineItem[]> {
  const [reports, medications, conditions, allergies] = await Promise.all([
    listReports(personId),
    listMedications(personId),
    listConditions(personId),
    listAllergies(personId),
  ]);

  const items: TimelineItem[] = [
    ...reports.map((r) => ({
      key: `report:${r.id}`,
      kind: "report" as const,
      date: r.report_date,
      title: r.title,
      subtitle: r.lab_name || (r.notes ? "notes" : null),
      payload: { id: r.id, person_id: r.person_id },
      createdAt: r.created_at,
    })),
    ...medications.map((m) => ({
      key: `medication:${m.id}`,
      kind: "medication" as const,
      date: m.started_on,
      title: m.name,
      subtitle: [m.dosage, m.frequency].filter(Boolean).join(" · ") || null,
      payload: { id: m.id, person_id: m.person_id },
      createdAt: m.created_at,
    })),
    ...conditions.map((c) => ({
      key: `condition:${c.id}`,
      kind: "condition" as const,
      date: c.diagnosed_on,
      title: c.name,
      subtitle: c.status,
      payload: { id: c.id, person_id: c.person_id },
      createdAt: c.created_at,
    })),
    ...allergies.map((a) => ({
      key: `allergy:${a.id}`,
      kind: "allergy" as const,
      date: a.noted_on ?? null,
      title: a.allergen,
      subtitle: a.reaction || a.severity || null,
      payload: { id: a.id, person_id: a.person_id },
      createdAt: a.created_at,
    })),
  ];

  return items.sort((a, b) => {
    const da = a.date ? new Date(`${a.date}T00:00:00`).getTime() : 0;
    const db = b.date ? new Date(`${b.date}T00:00:00`).getTime() : 0;
    if (da !== db) return db - da;
    return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
  });
}
