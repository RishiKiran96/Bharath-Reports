"use client";

// Health summary page (VF3): derived from canonical rows (blood group from the
// person; medicines/conditions/allergies from their repositories). The Blood
// group edit updates persons.blood_group (grant-listed column).
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Stack, Paper, Group, Text, Select, Alert } from "@mantine/core";
import { IconHeartbeat } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import CrudSection, { type CrudSectionConfig } from "@/components/health/CrudSection";
import {
  listMedications,
  createMedication as createMed,
  updateMedication as updateMed,
  deleteMedication as deleteMed,
  listConditions,
  createCondition as createCond,
  updateCondition as updateCond,
  deleteCondition as deleteCond,
  listAllergies,
  createAllergy as createAll,
  updateAllergy as updateAll,
  deleteAllergy as deleteAll,
} from "@/lib/data/health";
import { getPerson, updatePerson } from "@/lib/data/persons";
import { describeError } from "@/lib/data/errors";
import type { BloodGroup, Person } from "@/lib/domain/types";
import { BRAND } from "@/lib/theme";

function bloodOptions(t: (k: string) => string): { value: string; label: string }[] {
  return ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((v) => ({
    value: v,
    label: v === "" ? t("common:options.unknown") : v,
  }));
}

function dateToInput(value?: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00`) : null;
}

export default function SummaryPage() {
  const { t } = useTranslation(["summary", "common"]);
  const params = useParams<{ personId: string }>();
  const personId = params.personId;
  const [person, setPerson] = useState<Person | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const p = await getPerson(personId);
        if (cancelled) return;
        if (!p) setNotFound(true);
        else setPerson(p);
      } catch (err) {
        if (cancelled) return;
        const described = describeError(err);
        if (described.code === "denied" || described.code === "not_found") setNotFound(true);
        else setError(t(described.key));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [personId, t]);

  const medicationConfig: CrudSectionConfig = {
    listTitle: t("summary:medications"),
    addTitle: t("summary:addMedication"),
    emptyLabel: t("summary:noneYet"),
    fields: [
      { key: "name", label: t("summary:form.name"), type: "text", required: true },
      { key: "dosage", label: t("summary:form.dosage"), type: "text" },
      { key: "frequency", label: t("summary:form.frequency"), type: "text" },
      { key: "started_on", label: t("summary:form.startedOn"), type: "date" },
      { key: "ended_on", label: t("summary:form.endedOn"), type: "date" },
      { key: "active", label: t("summary:form.active"), type: "checkbox" },
      { key: "notes", label: t("summary:form.notes"), type: "textarea" },
    ],
    toRecord: (row) => {
      const r = row as { id: string; name: string; dosage?: string | null; frequency?: string | null; active?: boolean };
      return {
        id: r.id,
        title: r.name,
        subtitle: [r.dosage, r.frequency].filter(Boolean).join(" · ") || undefined,
        badge: { label: r.active === false ? t("summary:resolved") : t("summary:active"), color: r.active === false ? "gray" : "teal" },
        raw: r as unknown as Record<string, unknown>,
      };
    },
    toForm: (row) => {
      const r = (row ?? {}) as Partial<{ name: string; dosage: string | null; frequency: string | null; started_on: string | null; ended_on: string | null; active: boolean; notes: string | null }>;
      return {
        name: r.name ?? "",
        dosage: r.dosage ?? "",
        frequency: r.frequency ?? "",
        started_on: dateToInput(r.started_on),
        ended_on: dateToInput(r.ended_on),
        active: r.active ?? true,
        notes: r.notes ?? "",
      };
    },
    fromForm: (values) => {
      if (!String(values.name ?? "").trim()) return null;
      return {
        name: String(values.name).trim(),
        dosage: String(values.dosage ?? "").trim() || null,
        frequency: String(values.frequency ?? "").trim() || null,
        started_on: values.started_on ? (values.started_on as Date).toISOString().slice(0, 10) : null,
        ended_on: values.ended_on ? (values.ended_on as Date).toISOString().slice(0, 10) : null,
        active: Boolean(values.active ?? true),
        notes: String(values.notes ?? "").trim() || null,
      };
    },
    load: () => listMedications(personId),
    create: (values) =>
      createMed({
        person_id: personId,
        name: String(values.name),
        dosage: (values.dosage as string | null) ?? null,
        frequency: (values.frequency as string | null) ?? null,
        started_on: (values.started_on as string | null) ?? null,
        ended_on: (values.ended_on as string | null) ?? null,
        active: Boolean(values.active ?? true),
        notes: (values.notes as string | null) ?? null,
      }),
    update: (id, values) =>
      updateMed(id, {
        name: String(values.name),
        dosage: (values.dosage as string | null) ?? null,
        frequency: (values.frequency as string | null) ?? null,
        started_on: (values.started_on as string | null) ?? null,
        ended_on: (values.ended_on as string | null) ?? null,
        active: Boolean(values.active ?? true),
        notes: (values.notes as string | null) ?? null,
      }),
    remove: (id) => deleteMed(id),
  };

  const conditionConfig: CrudSectionConfig = {
    listTitle: t("summary:conditions"),
    addTitle: t("summary:addCondition"),
    emptyLabel: t("summary:noneYet"),
    fields: [
      { key: "name", label: t("summary:form.name"), type: "text", required: true },
      { key: "diagnosed_on", label: t("summary:form.diagnosedOn"), type: "date" },
      { key: "status", label: t("summary:form.status"), type: "select", options: [
        { value: "active", label: t("summary:active") },
        { value: "resolved", label: t("summary:resolved") },
      ] },
      { key: "notes", label: t("summary:form.notes"), type: "textarea" },
    ],
    toRecord: (row) => {
      const r = row as { id: string; name: string; diagnosed_on?: string | null; status: string };
      return {
        id: r.id,
        title: r.name,
        subtitle: r.diagnosed_on ? t("summary:diagnosedLabel", { date: r.diagnosed_on }) : undefined,
        badge: { label: r.status === "resolved" ? t("summary:resolved") : t("summary:active"), color: r.status === "resolved" ? "gray" : "plum" },
        raw: r as unknown as Record<string, unknown>,
      };
    },
    toForm: (row) => {
      const r = (row ?? {}) as Partial<{ name: string; diagnosed_on: string | null; status: string; notes: string | null }>;
      return { name: r.name ?? "", diagnosed_on: dateToInput(r.diagnosed_on), status: r.status ?? "active", notes: r.notes ?? "" };
    },
    fromForm: (values) => {
      if (!String(values.name ?? "").trim()) return null;
      return {
        name: String(values.name).trim(),
        diagnosed_on: values.diagnosed_on ? (values.diagnosed_on as Date).toISOString().slice(0, 10) : null,
        status: values.status ?? "active",
        notes: String(values.notes ?? "").trim() || null,
      };
    },
    load: () => listConditions(personId),
    create: (values) =>
      createCond({
        person_id: personId,
        name: String(values.name),
        diagnosed_on: (values.diagnosed_on as string | null) ?? null,
        status: (values.status as "active" | "resolved") ?? "active",
        notes: (values.notes as string | null) ?? null,
      }),
    update: (id, values) =>
      updateCond(id, {
        name: String(values.name),
        diagnosed_on: (values.diagnosed_on as string | null) ?? null,
        status: (values.status as "active" | "resolved") ?? "active",
        notes: (values.notes as string | null) ?? null,
      }),
    remove: (id) => deleteCond(id),
  };

  const allergyConfig: CrudSectionConfig = {
    listTitle: t("summary:allergies"),
    addTitle: t("summary:addAllergy"),
    emptyLabel: t("summary:noneYet"),
    fields: [
      { key: "allergen", label: t("summary:form.name"), type: "text", required: true },
      { key: "reaction", label: t("summary:form.reaction"), type: "text" },
      { key: "severity", label: t("summary:form.severity"), type: "select", options: [
        { value: "mild", label: t("summary:severity.mild") },
        { value: "moderate", label: t("summary:severity.moderate") },
        { value: "severe", label: t("summary:severity.severe") },
      ] },
      { key: "noted_on", label: t("summary:form.notedOn"), type: "date" },
      { key: "notes", label: t("summary:form.notes"), type: "textarea" },
    ],
    toRecord: (row) => {
      const r = row as { id: string; allergen: string; reaction?: string | null; severity?: string | null };
      return {
        id: r.id,
        title: r.allergen,
        subtitle: [r.reaction, r.severity].filter(Boolean).join(" · ") || undefined,
        badge: r.severity ? { label: t(`summary:severity.${r.severity}`), color: r.severity === "severe" ? "red" : r.severity === "moderate" ? "yellow" : "teal" } : undefined,
        raw: r as unknown as Record<string, unknown>,
      };
    },
    toForm: (row) => {
      const r = (row ?? {}) as Partial<{ allergen: string; reaction: string | null; severity: string | null; noted_on: string | null; notes: string | null }>;
      return { allergen: r.allergen ?? "", reaction: r.reaction ?? "", severity: r.severity ?? "", noted_on: dateToInput(r.noted_on), notes: r.notes ?? "" };
    },
    fromForm: (values) => {
      if (!String(values.allergen ?? "").trim()) return null;
      return {
        allergen: String(values.allergen).trim(),
        reaction: String(values.reaction ?? "").trim() || null,
        severity: String(values.severity ?? "") || null,
        noted_on: values.noted_on ? (values.noted_on as Date).toISOString().slice(0, 10) : null,
        notes: String(values.notes ?? "").trim() || null,
      };
    },
    load: () => listAllergies(personId),
    create: (values) =>
      createAll({
        person_id: personId,
        allergen: String(values.allergen),
        reaction: (values.reaction as string | null) ?? null,
        severity: (values.severity as "mild" | "moderate" | "severe" | null) ?? null,
        noted_on: (values.noted_on as string | null) ?? null,
        notes: (values.notes as string | null) ?? null,
      }),
    update: (id, values) =>
      updateAll(id, {
        allergen: String(values.allergen),
        reaction: (values.reaction as string | null) ?? null,
        severity: (values.severity as "mild" | "moderate" | "severe" | null) ?? null,
        noted_on: (values.noted_on as string | null) ?? null,
        notes: (values.notes as string | null) ?? null,
      }),
    remove: (id) => deleteAll(id),
  };

  if (loading) return <LoadingState message={t("common:loading")} />;
  if (notFound || !person) {
    return (
      <>
        <PageHeader title={t("summary:title")} />
        <Alert color="red">{t("common:error.notFound")}</Alert>
      </>
    );
  }

  return (
    <Stack gap="lg">
      <PageHeader title={t("summary:title")} subtitle={person.display_name} icon={IconHeartbeat} />

      {error && <Alert color="red">{error}</Alert>}

      <Paper withBorder p="lg" radius="xl">
        <Group gap="md" wrap="wrap">
          <Text fw={600}>{t("summary:bloodGroup")}</Text>
          <Select
            value={person.blood_group ?? ""}
            data={bloodOptions(t)}
            w={160}
            aria-label={t("summary:bloodGroup")}
            onChange={async (v) => {
              const bg = (v as BloodGroup) || null;
              try {
                await updatePerson(person.id, { blood_group: bg });
                setPerson({ ...person, blood_group: bg });
              } catch (err) {
                setError(t(describeError(err).key));
              }
            }}
          />
        </Group>
      </Paper>

      <CrudSection config={medicationConfig} />
      <CrudSection config={conditionConfig} />
      <CrudSection config={allergyConfig} />
      <div style={{ background: BRAND.background }} />
    </Stack>
  );
}
