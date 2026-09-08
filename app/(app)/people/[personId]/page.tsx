"use client";

// Person profile page (VF1/VF2): header card, quick actions, timeline feed.
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Stack,
  Group,
  Avatar,
  Text,
  Badge,
  Button,
  Alert,
  Tabs,
  Paper,
  ActionIcon,
  Modal,
} from "@mantine/core";
import { IconPlus, IconFileText, IconHeartbeat, IconTrash, IconSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import Timeline from "@/components/health/Timeline";
import { initials, relationshipLabel } from "@/components/family/PersonCard";
import { getPerson, deletePerson, isAdultPerson, ageFromDob } from "@/lib/data/persons";
import { buildTimeline, type TimelineItem } from "@/lib/data/timeline";
import { describeError } from "@/lib/data/errors";
import type { Person } from "@/lib/domain/types";
import { BRAND } from "@/lib/theme";

export default function PersonPage() {
  const { t } = useTranslation(["family", "common", "reports", "nav"]);
  const router = useRouter();
  const params = useParams<{ personId: string }>();
  const id = params.personId;

  const [person, setPerson] = useState<Person | null>(null);
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const p = await getPerson(id);
        if (cancelled) return;
        if (!p) {
          setNotFound(true);
          return;
        }
        setNotFound(false);
        setError(null);
        setPerson(p);
        const timeline = await buildTimeline(id);
        if (cancelled) return;
        setItems(timeline);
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
  }, [id, t]);

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deletePerson(id);
      router.replace("/dashboard");
    } catch (err) {
      const described = describeError(err);
      setError(t(described.key));
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <LoadingState message={t("common:loading")} />;

  if (notFound || !person) {
    return (
      <>
        <PageHeader title={t("family:personNotFound")} />
        <Alert color="red">{t("family:personNotFound")}</Alert>
        <Button mt="md" variant="default" onClick={() => router.replace("/dashboard")}>
          {t("nav:backToDashboard")}
        </Button>
      </>
    );
  }

  const age = ageFromDob(person.date_of_birth);
  const adult = isAdultPerson(person);

  return (
    <Stack gap="lg">
      <PageHeader
        title={person.display_name}
        subtitle={`${relationshipLabel(person.relationship, t)}${age !== null ? ` · ${t("family:ageYears", { age })}` : ""}`}
        actions={
          <Group gap="xs">
            <Button
              component="a"
              href={`/people/${id}/reports/new`}
              leftSection={<IconPlus size={16} />}
            >
              {t("reports:add")}
            </Button>
            <ActionIcon
              variant="light"
              color="red"
              aria-label={t("common:actions.delete")}
              onClick={() => setConfirmDelete(true)}
            >
              <IconTrash size={18} />
            </ActionIcon>
          </Group>
        }
      />

      {error && <Alert color="red">{error}</Alert>}

      <Paper withBorder p="lg" radius="xl">
        <Group gap="lg" wrap="wrap">
          <Avatar size={72} radius="xl" color="plum" bg={BRAND.surface}>
            {initials(person.display_name)}
          </Avatar>
          <Stack gap={4}>
            <Group gap="xs">
              <Badge variant="light" color="plum">
                {relationshipLabel(person.relationship, t)}
              </Badge>
              {!adult && (
                <Badge variant="outline" color="teal">
                  {t("family:childAccount")}
                </Badge>
              )}
            </Group>
            <Text size="sm" c="dimmed">
              {person.date_of_birth
                ? t("family:dobLabel", { date: person.date_of_birth })
                : t("family:dobNotSet")}
              {person.blood_group ? ` · ${t("family:bloodLabel", { group: person.blood_group })}` : ""}
            </Text>
          </Stack>
        </Group>
      </Paper>

      <Tabs defaultValue="timeline" keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="timeline" leftSection={<IconFileText size={16} />}>
            {t("reports:timelineTitle", "Timeline")}
          </Tabs.Tab>
          <Tabs.Tab
            value="summary"
            leftSection={<IconHeartbeat size={16} />}
            onClick={() => router.push(`/people/${id}/summary`)}
          >
            {t("reports:summaryTab", "Summary")}
          </Tabs.Tab>
          <Tabs.Tab
            value="search"
            leftSection={<IconSearch size={16} />}
            onClick={() => router.push(`/search?person=${id}`)}
          >
            {t("reports:searchTab", "Search")}
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="timeline" pt="lg">
          <Timeline items={items} personId={id} />
        </Tabs.Panel>
      </Tabs>

      <Modal
        opened={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("reports:deletePersonTitle", "Delete this family member?")}
        centered
      >
        <Stack gap="md">
          <Text size="sm">
            {t("reports:deletePersonBody", "All reports, results, medicines, conditions and allergies for this person will be deleted. This cannot be undone.")}
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirmDelete(false)}>
              {t("common:actions.cancel")}
            </Button>
            <Button color="red" loading={deleting} onClick={() => void handleDelete()}>
              {t("common:actions.delete")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
