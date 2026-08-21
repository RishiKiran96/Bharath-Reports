"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/layout/PageHeader.jsx.
// Licensed under Apache-2.0; modified for Bharath Reports.
//
// Changes: Next.js App Router (next/link + useRouter) instead of react-router;
// no AuthContext/admin logic; Mantine primitives; brand styling. Navigation
// lives in the app shell, so this header renders title/back/actions only.
import Link from "next/link";
import { Group, Title, Text, Button, Stack } from "@mantine/core";
import { IconArrowLeft, type Icon as TablerIconType } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: TablerIconType;
  /** Defaults to the translated "Back to dashboard" link. */
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
  actions?: React.ReactNode;
  "aria-label"?: string;
}

export default function PageHeader({
  title,
  subtitle,
  icon: Icon,
  backHref = "/dashboard",
  backLabel,
  onBack,
  actions,
}: PageHeaderProps) {
  const { t } = useTranslation("nav");
  const label = backLabel ?? t("backToDashboard");

  return (
    <Group justify="space-between" align="flex-start" gap="md" wrap="wrap" mb="md">
      <Group gap="sm" align="center">
        {onBack ? (
          <Button
            variant="subtle"
            color="plum"
            leftSection={<IconArrowLeft size={16} />}
            onClick={onBack}
            aria-label={label}
          >
            {label}
          </Button>
        ) : (
          <Button
            variant="subtle"
            color="plum"
            leftSection={<IconArrowLeft size={16} />}
            component={Link}
            href={backHref}
            aria-label={label}
          >
            {label}
          </Button>
        )}
        <Stack gap={0}>
          <Title order={2} fw={600}>
            {Icon && (
              <Icon
                size={24}
                stroke={1.5}
                style={{ verticalAlign: "-4px", marginInlineEnd: "8px" }}
              />
            )}
            {title}
          </Title>
          {subtitle && (
            <Text size="sm" c="dimmed">
              {subtitle}
            </Text>
          )}
        </Stack>
      </Group>
      {actions && (
        <Group gap="xs" justify="flex-end">
          {actions}
        </Group>
      )}
    </Group>
  );
}
