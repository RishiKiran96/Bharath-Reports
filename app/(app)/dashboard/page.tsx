"use client";

// Family dashboard (VF1). Card grid adapted from MediKeep Dashboard →
// PatientSelector/Patient-Info composition; data from typed repositories.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SimpleGrid, Stack, Alert, Group, Button, Text } from "@mantine/core";
import { IconPlus, IconUsers } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import PersonCard, { AddPersonCard, PersonAvatarFallback } from "@/components/family/PersonCard";
import { listPersons } from "@/lib/data/persons";
import { listMyFamilies, listMyMemberships } from "@/lib/data/families";
import { describeError } from "@/lib/data/errors";
import type { Family, Person } from "@/lib/domain/types";
import { BRAND } from "@/lib/theme";

export default function DashboardPage() {
  const { t } = useTranslation(["family", "common"]);
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [families, setFamilies] = useState<Family[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  const [isMember, setIsMember] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [fam, memberships, people] = await Promise.all([
          listMyFamilies(),
          listMyMemberships(),
          listPersons(),
        ]);
        if (cancelled) return;
        setFamilies(fam);
        setIsMember(memberships.length > 0);
        setPersons(people);
      } catch (err) {
        if (!cancelled) {
          const described = describeError(err);
          if (described.code === "auth_required") router.replace("/login");
          else setError(t(described.key));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, t]);

  if (loading) return <LoadingState message={t("common:loading")} />;

  // Invite-only, pre-onboarding guard is handled by AuthShell; if a stale
  // account has no memberships or persons the user is redirected to onboarding.
  if (!isMember && persons.length === 0) {
    router.replace("/onboarding");
    return <LoadingState message={t("common:loading")} />;
  }

  return (
    <Stack gap="lg">
      <PageHeader
        title={t("dashboardTitle")}
        subtitle={t("dashboardSubtitle")}
        icon={IconUsers}
        actions={
          <Button component="a" href="/people/new" leftSection={<IconPlus size={16} />}>
            {t("addMember")}
          </Button>
        }
      />

      {error && <Alert color="red">{error}</Alert>}

      {families.map((family) => (
        <Text key={family.id} size="xs" c="dimmed" tt="uppercase" fw={600}>
          {family.name}
        </Text>
      ))}

      {persons.length > 0 ? (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          {persons.map((person) => (
            <PersonCard key={person.id} person={person} />
          ))}
          <AddPersonCard />
        </SimpleGrid>
      ) : (
        <PersonAvatarFallback />
      )}

      <Group gap="sm">
        <Button
          variant="light"
          color="plum"
          component="a"
          href="/people/new?relationship=child"
          leftSection={<IconPlus size={16} />}
        >
          {t("addChild")}
        </Button>
        <Button
          variant="light"
          color="plum"
          component="a"
          href="/people/new?relationship=spouse"
          leftSection={<IconPlus size={16} />}
        >
          {t("addAdult")}
        </Button>
      </Group>
      <div style={{ background: BRAND.background }} />
    </Stack>
  );
}
