"use client";

// Authed search (VF2/7.5). Results are computed in memory; medical terms
// never enter URLs or browser history.
import { useState } from "react";
import Link from "next/link";
import { Stack, TextInput, Group, Badge, Paper, Text, Alert, Loader } from "@mantine/core";
import { IconSearch, IconFileText, IconPill, IconHeartbeat, IconAlertTriangle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import PageHeader from "@/components/ui/PageHeader";
import EmptyState from "@/components/ui/EmptyState";
import { searchAuthorizedData, type SearchHit } from "@/lib/data/search";
import { describeError } from "@/lib/data/errors";
import { BRAND } from "@/lib/theme";

const KIND_META: Record<string, { label: string; icon: typeof IconFileText }> = {
  report: { label: "Report", icon: IconFileText },
  medication: { label: "Medication", icon: IconPill },
  condition: { label: "Condition", icon: IconHeartbeat },
  allergy: { label: "Allergy", icon: IconAlertTriangle },
};

export default function SearchPage() {
  const { t } = useTranslation(["common", "nav"]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const run = async (q: string) => {
    setQuery(q);
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setSearched(false);
      return;
    }
    setError(null);
    try {
      const results = await searchAuthorizedData(trimmed);
      setHits(results);
      setSearched(true);
    } catch (err) {
      setError(t(describeError(err).key));
      setSearched(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Stack gap="lg">
      <PageHeader title={t("nav:search")} icon={IconSearch} />
      <TextInput
        placeholder={t("common:searchPlaceholder")}
        value={query}
        onChange={(e) => void run(e.currentTarget.value)}
        size="lg"
        radius="lg"
        leftSection={<IconSearch size={18} />}
        aria-label={t("a11y.searchLabel")}
        autoFocus
      />

      {error && <Alert color="red">{error}</Alert>}
      {loading && (
        <Group role="status" aria-live="polite" gap="xs">
          <Loader color="plum" size="sm" aria-hidden="true" />
          <Text size="sm" c="dimmed">
            {t("common:status.loading")}
          </Text>
        </Group>
      )}

      {searched && !loading && hits.length === 0 && (
        <EmptyState
          emoji="🔍"
          title={t("empty.filteredTitle")}
          message={t("empty.filteredMessage")}
        />
      )}

      {hits.map((hit) => {
        const meta = KIND_META[hit.type] ?? KIND_META.report;
        const href =
          hit.type === "report"
            ? `/people/${hit.personId}/reports/${hit.id}`
            : `/people/${hit.personId}`;
        return (
          <Paper key={`${hit.type}:${hit.id}`} withBorder p="md" radius="lg" component={Link} href={href} style={{ textDecoration: "none" }}>
            <Group justify="space-between" wrap="nowrap">
              <Group gap="md" wrap="nowrap">
                <meta.icon size={20} stroke={1.5} color={BRAND.plum} />
                <Stack gap={2}>
                  <Text fw={600} size="sm" c={BRAND.ink}>
                    {hit.title}
                  </Text>
                  <Group gap="xs">
                    <Badge variant="light" color="gray" size="xs" tt="none">
                      {meta.label}
                    </Badge>
                    <Text size="xs" c="dimmed">
                      {hit.personName}
                    </Text>
                    {hit.date && (
                      <Text size="xs" c="dimmed">
                        {hit.date}
                      </Text>
                    )}
                  </Group>
                </Stack>
              </Group>
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}
