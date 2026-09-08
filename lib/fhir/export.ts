// Client-side FHIR R4 export boundary (FHIR1/7.10).
//
// Uses the maintained Medplum FHIR R4 types (@medplum/fhirtypes@5.1.31,
// PACKAGE). Mappings are written by Blue Arrow against the existing schema and
// MUST NOT invent clinical codes: source text and uncertainty are preserved,
// no codes, no interpretation. Output is built and validated synthetically in
// tests only — never in production transit or browser persistence.
import type {
  AllergyIntolerance,
  Bundle,
  Condition,
  DiagnosticReport,
  MedicationStatement,
  Observation,
  Patient,
} from "@medplum/fhirtypes";
import type { ExportBundle } from "@/lib/domain/export";

// Source primary keys are database UUIDs. A Bundle collection may use UUID
// URNs as absolute, self-contained `fullUrl` values; every intra-bundle
// reference below uses the same URI rather than an unresolved relative path.
function bundleReference(id: string): string {
  return `urn:uuid:${id}`;
}

export function personToPatient(p: ExportBundle["persons"][number]): Patient {
  const patient: Patient = {
    resourceType: "Patient",
    id: p.id,
    identifier: [{ system: "https://bharathreports.com/id/person", value: p.id }],
    name: [{ text: p.display_name }],
  };
  if (p.date_of_birth) patient.birthDate = p.date_of_birth;
  if (p.sex) patient.gender = mapGender(p.sex);
  if (p.blood_group) {
    // Representation is display-only; no clinical coding claim.
    patient.extension = [
      {
        url: "https://bharathreports.com/structures/blood-group",
        valueString: p.blood_group,
      },
    ];
  }
  return patient;
}

function mapGender(sex: string): Patient["gender"] {
  switch (sex) {
    case "male":
      return "male";
    case "female":
      return "female";
    case "other":
      return "other";
    default:
      return "unknown";
  }
}

export function reportToResources(report: ExportBundle["persons"][number]["reports"][number]): (DiagnosticReport | Observation)[] {
  const resources: (DiagnosticReport | Observation)[] = [];
  for (const result of report.results ?? []) {
    const observation: Observation = {
      resourceType: "Observation",
      id: result.id,
      // The source has no lab-verification lifecycle. `unknown` is a valid
      // R4 status and avoids asserting that a user-entered result is final.
      status: "unknown",
      code: {
        text: result.test_name, // source text; deliberately no LOINC code
      },
      subject: { reference: bundleReference(report.person_id) },
      valueString: [result.result_value, result.unit].filter(Boolean).join(" "),
    };
    if (result.reference_range) {
      observation.referenceRange = [{ text: result.reference_range }];
    }
    if (result.flag) observation.interpretation = [{ text: result.flag }];
    resources.push(observation);
  }

  const diagnosticReport: DiagnosticReport = {
    resourceType: "DiagnosticReport",
    id: report.id,
    // The source has no report-verification lifecycle; do not invent final.
    status: "unknown",
    code: { text: report.title },
    subject: { reference: bundleReference(report.person_id) },
    // report_date is a calendar date in the source record; no timezone is
    // fabricated. A plain FHIR date string (dateTime with date precision).
    effectiveDateTime: report.report_date,
    result: (report.results ?? []).map((r) => ({ reference: bundleReference(r.id) })),
  };
  if (report.lab_name) diagnosticReport.performer = [{ display: report.lab_name }];
  // `notes` is free source text, not a coded interpretation. FHIR's
  // conclusion is the closest R4 narrative field on DiagnosticReport.
  if (report.notes) diagnosticReport.conclusion = report.notes;
  resources.push(diagnosticReport);
  return resources;
}

export function medicationToStatement(m: ExportBundle["persons"][number]["medications"][number], personId: string): MedicationStatement {
  return {
    resourceType: "MedicationStatement",
    id: m.id,
    status: m.active === false ? "stopped" : "active",
    medicationCodeableConcept: { text: m.name },
    subject: { reference: bundleReference(personId) },
    ...(m.started_on || m.ended_on
      ? {
          effectivePeriod: {
            ...(m.started_on ? { start: m.started_on } : {}),
            ...(m.ended_on ? { end: m.ended_on } : {}),
          },
        }
      : {}),
    ...(m.notes ? { note: [{ text: m.notes }] } : {}),
    ...(m.dosage || m.frequency
      ? {
          dosage: [
            {
              text: [m.dosage, m.frequency].filter(Boolean).join(" · ") || undefined,
            },
          ],
        }
      : {}),
  };
}

export function conditionToResource(c: ExportBundle["persons"][number]["conditions"][number], personId: string): Condition {
  return {
    resourceType: "Condition",
    id: c.id,
    clinicalStatus: {
      coding: [{ code: c.status === "resolved" ? "resolved" : "active", system: "http://terminology.hl7.org/CodeSystem/condition-clinical" }],
    },
    code: { text: c.name },
    subject: { reference: bundleReference(personId) },
    ...(c.diagnosed_on ? { onsetDateTime: c.diagnosed_on } : {}),
    ...(c.notes ? { note: [{ text: c.notes }] } : {}),
  };
}

export function allergyToResource(a: ExportBundle["persons"][number]["allergies"][number], personId: string): AllergyIntolerance {
  // The Blue Arrow allergy record has no clinical status field, so no
  // allergyintolerance-clinical coding is emitted (that would invent an
  // assertion). Reaction source text and severity are preserved only when a
  // reaction description is available.
  //
  // FHIR requires reaction.manifestation to be present. We only emit a
  // reaction block when there is a manifestation description to preserve
  // honestly; a severity with no reaction text is dropped rather than
  // fabricating a manifestation.
  return {
    resourceType: "AllergyIntolerance",
    id: a.id,
    code: { text: a.allergen },
    patient: { reference: bundleReference(personId) },
    ...(a.noted_on ? { recordedDate: a.noted_on } : {}),
    ...(a.notes ? { note: [{ text: a.notes }] } : {}),
    ...(a.reaction
      ? {
          reaction: [
            {
              manifestation: [{ text: a.reaction }],
              ...(a.severity ? { severity: a.severity } : {}),
            },
          ],
        }
      : {}),
  };
}

export function buildFhirBundle(bundle: ExportBundle): Bundle {
  const entries: Bundle["entry"] = [];

  const add = (resource: NonNullable<Bundle["entry"]>[number]["resource"]) => {
    if (!resource?.id) throw new Error("FHIR export resource is missing a source id");
    entries.push({ fullUrl: bundleReference(resource.id), resource });
  };

  for (const person of bundle.persons) {
    add(personToPatient(person));
    for (const report of person.reports) {
      for (const resource of reportToResources(report)) add(resource);
    }
    for (const m of person.medications) add(medicationToStatement(m, person.id));
    for (const c of person.conditions) add(conditionToResource(c, person.id));
    for (const a of person.allergies) add(allergyToResource(a, person.id));
  }

  return {
    resourceType: "Bundle",
    type: "collection",
    timestamp: bundle.exportedAt,
    entry: entries,
  };
}
