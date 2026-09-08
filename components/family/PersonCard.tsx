"use client";

// Person card for the family dashboard.
//
// Card composition (initials avatar, DOB/age, relationship) adapted from
// afairgiant/MediKeep@0638d50 frontend/src/components/medical/PatientSelector.jsx
// and pages/medical/Patient-Info.jsx (Apache-2.0). "Patient" naming replaced
// with "family member" per the reuse plan; data comes from typed repositories.
import Link from "next/link";
import { Card, Group, Text, Avatar, Badge, Stack, ActionIcon } from "@mantine/core";
import { IconPlus, IconHeartbeat } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { Person } from "@/lib/domain/types";
import { ageFromDob, isAdultPerson } from "@/lib/data/persons";
import { BRAND } from "@/lib/theme";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase() || "?";
}

export function relationshipKey(relationship: Person["relationship"]): string {
  return `relationship.${relationship}`;
}

export function relationshipLabel(
  relationship: Person["relationship"],
  t?: (key: string) => string
): string {
  if (t) return t(relationshipKey(relationship));
  const map: Record<Person["relationship"], string> = {
    self: "Myself",
    spouse: "Spouse",
    parent: "Parent",
    child: "Child",
    sibling: "Sibling",
    grandparent: "Grandparent",
    other: "Other",
  };
  return map[relationship] ?? relationship;
}

export default function PersonCard({ person }: { person: Person }) {
  const { t } = useTranslation("family");
  const age = ageFromDob(person.date_of_birth);
  const adult = isAdultPerson(person);

  return (
    <Card
      component={Link}
      href={`/people/${person.id}`}
      withBorder
      p="lg"
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        textDecoration: "none",
        minHeight: 96,
      }}
    >
      <Group gap="md" wrap="nowrap">
        <Avatar size={52} radius="xl" color="plum" bg={BRAND.surface}>
          {initials(person.display_name)}
        </Avatar>
        <Stack gap={2}>
          <Text fw={600} c={BRAND.ink} size="md">
            {person.display_name}
          </Text>
          <Group gap="xs">
            <Badge variant="light" color="plum" size="sm">
              {relationshipLabel(person.relationship, t)}
            </Badge>
            {age !== null && (
              <Text size="xs" c="dimmed">
                {t("ageYears", { age })}
              </Text>
            )}
          </Group>
        </Stack>
      </Group>
      {!adult && (
        <Badge color="teal" variant="outline" size="sm">
          {t("childAccount", "Child")}
        </Badge>
      )}
    </Card>
  );
}

export function AddPersonCard() {
  const { t } = useTranslation("family");
  return (
    <Card
      component={Link}
      href="/people/new"
      withBorder
      p="lg"
      style={{
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: 96,
        borderStyle: "dashed",
        textDecoration: "none",
      }}
    >
      <Group gap="sm">
        <ActionIcon variant="light" color="plum" radius="xl" size="lg">
          <IconPlus size={20} />
        </ActionIcon>
        <Stack gap={0}>
          <Text fw={600} c={BRAND.plum}>
            {t("addMember")}
          </Text>
          <Text size="xs" c="dimmed">
            {t("addMemberHint")}
          </Text>
        </Stack>
      </Group>
    </Card>
  );
}

export function PersonAvatarFallback() {
  const { t } = useTranslation("family");
  return (
    <Card withBorder p="xl" style={{ textAlign: "center" }}>
      <IconHeartbeat size={40} stroke={1.2} color={BRAND.mauve} />
      <Text mt="sm" size="sm" c="dimmed">
        {t("noMembers")}
      </Text>
    </Card>
  );
}
