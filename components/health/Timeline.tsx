"use client";

// Person timeline (VF2/7.5). Composition from Health Samurai patient-chart
// (src/routes/_app/patients_.$patientId.tsx, MIT) simplified to a single
// reverse-chronological feed of reports/medications/conditions/allergies.
import Link from "next/link";
import { Stack, Group, Paper, Text, Badge, ThemeIcon } from "@mantine/core";
import {
  IconFileText,
  IconPill,
  IconHeartbeat,
  IconAlertTriangle,
  IconChevronRight,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { TimelineItem } from "@/lib/data/timeline";
import { BRAND } from "@/lib/theme";

const ICONS: Record<string, { icon: typeof IconFileText; color: string }> = {
  report: { icon: IconFileText, color: BRAND.plum },
  medication: { icon: IconPill, color: BRAND.mauve },
  condition: { icon: IconHeartbeat, color: BRAND.plum },
  allergy: { icon: IconAlertTriangle, color: "var(--mantine-color-red-6)" },
};

export function formatDisplayDate(iso?: string | null): string {
  if (!iso) return "";
  // YYYY-MM-DD (or full timestamp) → DD MMM YYYY
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso.slice(0, 10);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
}

export default function Timeline({ items, personId }: { items: TimelineItem[]; personId?: string }) {
  const { t } = useTranslation("common");

  if (items.length === 0) {
    return (
      <Paper withBorder p="lg" radius="lg">
        <Text size="sm" c="dimmed" ta="center">
          {t("empty.noDataMessage")}
        </Text>
      </Paper>
    );
  }

  return (
    <Stack gap="sm">
      {items.map((item) => {
        const meta = ICONS[item.kind] ?? ICONS.report;
        const Icon = meta.icon;
        const href =
          item.kind === "report" && personId
            ? `/people/${personId}/reports/${String(item.payload.id)}`
            : personId
              ? `/people/${personId}`
              : "/dashboard";
        return (
          <Paper key={item.key} withBorder p="md" radius="lg" component={Link} href={href} style={{ textDecoration: "none" }}>
            <Group justify="space-between" wrap="nowrap">
              <Group gap="md" wrap="nowrap">
                <ThemeIcon variant="light" color="plum" radius="xl" size={40}>
                  <Icon size={20} stroke={1.5} />
                </ThemeIcon>
                <Stack gap={2}>
                  <Text fw={600} c={BRAND.ink} size="sm">
                    {item.title}
                  </Text>
                  {item.subtitle && (
                    <Text size="xs" c="dimmed">
                      {item.subtitle}
                    </Text>
                  )}
                  <Badge variant="light" color="gray" size="xs" tt="none">
                    {item.kind}
                  </Badge>
                </Stack>
              </Group>
              <Group gap="xs" wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {formatDisplayDate(item.date)}
                </Text>
                <IconChevronRight size={16} color={BRAND.mauve} />
              </Group>
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}
