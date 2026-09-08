import { describe, expect, it } from "vitest";
import type { AllergyIntolerance, Condition, DiagnosticReport, MedicationStatement, Observation } from "@medplum/fhirtypes";
import { buildFhirBundle, allergyToResource, conditionToResource, medicationToStatement, personToPatient, reportToResources } from "@/lib/fhir/export";
import type { ExportBundle } from "@/lib/domain/export";

function makeBundle(overrides: Partial<ExportBundle["persons"][number]> = {}): ExportBundle {
  return {
    exportedAt: "2026-08-21T10:00:00.000Z",
    schema: "bharath-reports-export.1",
    persons: [
      {
        id: "p1",
        display_name: "Aarav",
        relationship: "self",
        date_of_birth: "1990-05-14",
        sex: "male",
        blood_group: "O+",
        age: 36,
        reports: [],
        medications: [],
        conditions: [],
        allergies: [],
        ...overrides,
      },
    ],
  };
}

const reportFixture: ExportBundle["persons"][number]["reports"][number] = {
  id: "r1",
  person_id: "p1",
  report_date: "2026-01-01",
  lab_name: "City Lab",
  title: "Complete Blood Count",
  notes: "Reviewed against the original lab sheet.",
  created_by: null,
  created_at: "",
  updated_at: "",
  results: [
    {
      id: "x1",
      report_id: "r1",
      test_name: "Hemoglobin",
      result_value: "13.2",
      unit: "g/dL",
      reference_range: "13-17",
      flag: "normal",
      sort_order: 1,
      created_by: null,
      created_at: "",
      updated_at: "",
    },
    {
      id: "x2",
      report_id: "r1",
      test_name: "WBC",
      result_value: "8.1",
      unit: "x10^9/L",
      reference_range: "4-11",
      flag: null,
      sort_order: 2,
      created_by: null,
      created_at: "",
      updated_at: "",
    },
  ],
};

describe("personToPatient", () => {
  it("maps core demographics and preserves blood group as display-only extension", () => {
    const patient = personToPatient(makeBundle().persons[0]);
    expect(patient.resourceType).toBe("Patient");
    expect(patient.id).toBe("p1");
    expect(patient.birthDate).toBe("1990-05-14");
    expect(patient.gender).toBe("male");
    expect(patient.name?.[0]?.text).toBe("Aarav");
    expect(patient.extension?.[0]).toMatchObject({
      url: "https://bharathreports.com/structures/blood-group",
      valueString: "O+",
    });
    // No clinical coding invented on the patient.
    expect(patient.identifier).toEqual([
      { system: "https://bharathreports.com/id/person", value: "p1" },
    ]);
  });

  it("omits gender rather than inventing a value when sex is unknown", () => {
    const person = { ...makeBundle().persons[0], sex: null as never };
    const patient = personToPatient(person);
    expect(patient.gender).toBeUndefined();
  });
});

describe("reportToResources", () => {
  it("builds observations and a diagnostic report without invented LOINC codes", () => {
    const resources = reportToResources(reportFixture);
    const observations = resources.filter((r): r is Observation => r.resourceType === "Observation");
    const diagnostic = resources.find((r): r is DiagnosticReport => r.resourceType === "DiagnosticReport")!;

    expect(observations).toHaveLength(2);
    expect(observations[0].code).toEqual({ text: "Hemoglobin" });
    expect(observations[0].code?.coding).toBeUndefined();
    expect(observations[0].valueString).toBe("13.2 g/dL");
    expect(observations[0].subject?.reference).toBe("urn:uuid:p1");
    expect(observations[0].status).toBe("unknown");

    expect(diagnostic).toBeDefined();
    expect(diagnostic.code).toEqual({ text: "Complete Blood Count" });
    expect(diagnostic.code?.coding).toBeUndefined();
    expect(diagnostic.effectiveDateTime).toBe("2026-01-01");
    expect(diagnostic.subject?.reference).toBe("urn:uuid:p1");
    expect(diagnostic.status).toBe("unknown");
    expect(diagnostic.performer?.[0]?.display).toBe("City Lab");
    expect(diagnostic.conclusion).toBe("Reviewed against the original lab sheet.");
    expect(diagnostic.result).toEqual([
      { reference: "urn:uuid:x1" },
      { reference: "urn:uuid:x2" },
    ]);
  });

  it("omits flag interpretation when the source has none", () => {
    const resources = reportToResources(reportFixture);
    const observation = resources.find((r): r is Observation => r.resourceType === "Observation" && r.id === "x2")!;
    expect(observation.interpretation).toBeUndefined();
  });
});

describe("medicationToStatement", () => {
  it("maps active/stopped status and subject without inventing codes", () => {
    const active = medicationToStatement(
      {
        id: "m1",
        person_id: "p1",
        name: "Metformin",
        dosage: "500 mg",
        frequency: "twice daily",
        started_on: "2025-01-01",
        ended_on: null,
        active: true,
        notes: "Take with food.",
        created_by: null,
        created_at: "",
        updated_at: "",
      },
      "p1"
    );
    expect(active.resourceType).toBe("MedicationStatement");
    expect(active.status).toBe("active");
    expect(active.medicationCodeableConcept).toEqual({ text: "Metformin" });
    expect(active.medicationCodeableConcept?.coding).toBeUndefined();
    expect(active.subject?.reference).toBe("urn:uuid:p1");
    expect(active.dosage?.[0]?.text).toBe("500 mg · twice daily");
    expect(active.effectivePeriod).toEqual({ start: "2025-01-01" });
    expect(active.note).toEqual([{ text: "Take with food." }]);

    const stopped = medicationToStatement(
      {
        id: "m2",
        person_id: "p1",
        name: "Cetirizine",
        dosage: null,
        frequency: null,
        started_on: null,
        ended_on: null,
        active: false,
        notes: null,
        created_by: null,
        created_at: "",
        updated_at: "",
      },
      "p1"
    );
    expect(stopped.status).toBe("stopped");
  });
});

describe("conditionToResource", () => {
  it("maps the source status to the condition-clinical code honestly", () => {
    const condition = conditionToResource(
      {
        id: "c1",
        person_id: "p1",
        name: "Asthma",
        diagnosed_on: "2020-03-01",
        status: "active",
        notes: "Seasonal symptoms worsen in March.",
        created_by: null,
        created_at: "",
        updated_at: "",
      },
      "p1"
    ) as Condition;
    expect(condition.resourceType).toBe("Condition");
    expect(condition.code).toEqual({ text: "Asthma" });
    expect(condition.code?.coding).toBeUndefined();
    expect(condition.clinicalStatus?.coding?.[0]).toMatchObject({
      code: "active",
      system: "http://terminology.hl7.org/CodeSystem/condition-clinical",
    });
    expect(condition.subject?.reference).toBe("urn:uuid:p1");
    expect(condition.onsetDateTime).toBe("2020-03-01");
    expect(condition.note).toEqual([{ text: "Seasonal symptoms worsen in March." }]);
  });
});

describe("allergyToResource", () => {
  it("does not invent a clinical status or verification status", () => {
    const allergy = allergyToResource(
      {
        id: "a1",
        person_id: "p1",
        allergen: "Penicillin",
        reaction: "Rash",
        severity: "severe",
        noted_on: "2024-06-10",
        notes: "Avoid penicillin-class antibiotics.",
        created_by: null,
        created_at: "",
        updated_at: "",
      },
      "p1"
    ) as AllergyIntolerance;
    expect(allergy.resourceType).toBe("AllergyIntolerance");
    expect(allergy.clinicalStatus).toBeUndefined();
    expect(allergy.verificationStatus).toBeUndefined();
    expect(allergy.code).toEqual({ text: "Penicillin" });
    expect(allergy.code?.coding).toBeUndefined();
    expect(allergy.patient?.reference).toBe("urn:uuid:p1");
    expect(allergy.reaction?.[0]?.manifestation).toEqual([{ text: "Rash" }]);
    expect(allergy.reaction?.[0]?.severity).toBe("severe");
    expect(allergy.recordedDate).toBe("2024-06-10");
    expect(allergy.note).toEqual([{ text: "Avoid penicillin-class antibiotics." }]);
  });

  it("omits the reaction block when there is no manifestation text", () => {
    const allergy = allergyToResource(
      {
        id: "a2",
        person_id: "p1",
        allergen: "Latex",
        reaction: null,
        severity: "mild",
        noted_on: null,
        notes: null,
        created_by: null,
        created_at: "",
        updated_at: "",
      },
      "p1"
    ) as AllergyIntolerance;
    expect(allergy.reaction).toBeUndefined();
  });
});

describe("buildFhirBundle", () => {
  it("uses the database UUID as a valid, stable fullUrl suffix", () => {
    const personId = "11111111-1111-4111-8111-111111111111";
    const fhir = buildFhirBundle(makeBundle({ id: personId }));
    expect(fhir.entry?.[0]?.fullUrl).toBe(`urn:uuid:${personId}`);
  });

  it("produces a collection bundle with resolvable essential resource relationships", () => {
    const bundle = makeBundle({
      reports: [reportFixture],
      medications: [
        {
          id: "m1",
          person_id: "p1",
          name: "Metformin",
          dosage: "500 mg",
          frequency: null,
          started_on: null,
          ended_on: null,
          active: true,
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
      conditions: [
        {
          id: "c1",
          person_id: "p1",
          name: "Asthma",
          diagnosed_on: null,
          status: "active",
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
      allergies: [
        {
          id: "a1",
          person_id: "p1",
          allergen: "Penicillin",
          reaction: "Rash",
          severity: "severe",
          noted_on: null,
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
    });

    const fhir = buildFhirBundle(bundle);
    expect(fhir.resourceType).toBe("Bundle");
    expect(fhir.type).toBe("collection");
    expect(fhir.entry).toBeDefined();

    const entries = fhir.entry!;
    const resources = entries.flatMap((e) => (e.resource ? [e.resource] : []));
    const fullUrls = new Set<string>();
    for (const entry of entries) {
      expect(entry.resource?.id).toBeTruthy();
      expect(entry.fullUrl).toBe(`urn:uuid:${entry.resource?.id}`);
      fullUrls.add(entry.fullUrl!);
    }

    // Every reference resolves to an absolute fullUrl in this bundle.
    const observations = resources.filter((r) => r.resourceType === "Observation");
    const diagnostic = resources.find((r) => r.resourceType === "DiagnosticReport")!;
    expect(observations).toHaveLength(2);

    for (const o of observations as Observation[]) {
      expect(fullUrls.has(o.subject?.reference ?? "")).toBe(true);
    }
    for (const ref of (diagnostic as DiagnosticReport).result ?? []) {
      expect(fullUrls.has(ref.reference ?? "")).toBe(true);
    }
    expect(fullUrls.has((diagnostic as DiagnosticReport).subject?.reference ?? "")).toBe(true);

    const medication = resources.find((r) => r.resourceType === "MedicationStatement") as MedicationStatement;
    expect(fullUrls.has(medication.subject?.reference ?? "")).toBe(true);

    const condition = resources.find((r) => r.resourceType === "Condition") as Condition;
    expect(fullUrls.has(condition.subject?.reference ?? "")).toBe(true);

    const allergy = resources.find((r) => r.resourceType === "AllergyIntolerance") as AllergyIntolerance;
    expect(fullUrls.has(allergy.patient?.reference ?? "")).toBe(true);
  });
});
