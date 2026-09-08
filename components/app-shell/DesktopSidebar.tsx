"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/navigation/DesktopSidebar.jsx and
// HealthSamurai/phr@b2f88ca3 src/components/app-sidebar.tsx.
// Licensed under Apache-2.0 (MediKeep) and MIT (Health Samurai);
// modified for Bharath Reports.
//
// Changes: Next.js App Router links (next/link) and usePathname instead of
// react-router; Blue Arrow nav sections; no admin/practitioner/insurance/
// notification/backup items; brand plum styling; 44px touch targets.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, Stack, Group, Text, Divider, UnstyledButton, Image } from "@mantine/core";
import { IconLogout } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { NAV_SECTIONS, type NavItem } from "./nav-config";
import { BRAND } from "@/lib/theme";

export interface UserInfo {
  displayName: string;
  /** Family role label shown under the name. */
  roleLabel?: string;
}

export interface DesktopSidebarProps {
  userInfo?: UserInfo;
  onLogout?: () => void;
}

function isActivePath(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  if (item.href === "/dashboard") return pathname === "/dashboard";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export default function DesktopSidebar({ userInfo, onLogout }: DesktopSidebarProps) {
  const pathname = usePathname();
  const { t } = useTranslation(["nav", "common"]);

  return (
    <Stack h="100%" justify="space-between" gap="md" px="sm" py="md">
      <Stack gap="md">
        <Group gap="xs" px="sm">
          <Image src="/bharath-reports-mark.png" alt="" w={28} h={28} />
          <Text fw={700} c={BRAND.ink} size="lg">
            {t("common:appName")}
          </Text>
        </Group>
        <Divider color={BRAND.border} />

        <Box component="nav" aria-label={t("nav:section.records")}>
          {NAV_SECTIONS.map((section) => (
            <Stack key={section.id} gap={4}>
              {section.titleKey && (
                <Text size="xs" fw={600} c="dimmed" tt="uppercase" px="sm" pb={2}>
                  {t(section.titleKey)}
                </Text>
              )}
              {section.items.map((item) => {
                const active = isActivePath(pathname, item);
                return (
                  <UnstyledButton
                    key={item.id}
                    component={Link}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "12px 16px",
                      borderRadius: 10,
                      minHeight: 44,
                      color: active ? BRAND.plum : "var(--mantine-color-plum-6)",
                      backgroundColor: active ? BRAND.surface : "transparent",
                      fontWeight: active ? 600 : 500,
                      fontSize: 14,
                    }}
                  >
                    <item.icon size={20} stroke={1.6} />
                    <Text size="sm" fw={active ? 600 : 500}>
                      {t(item.labelKey)}
                    </Text>
                  </UnstyledButton>
                );
              })}
            </Stack>
          ))}
        </Box>
      </Stack>

      <Stack gap="xs">
        <Divider color={BRAND.border} />
        {userInfo && (
          <Stack gap={0} px="sm">
            <Text size="sm" fw={600} c={BRAND.ink}>
              {userInfo.displayName}
            </Text>
            {userInfo.roleLabel && (
              <Text size="xs" c="dimmed">
                {userInfo.roleLabel}
              </Text>
            )}
          </Stack>
        )}
        {onLogout && (
          <UnstyledButton
            onClick={onLogout}
            aria-label={t("logout")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 16px",
              borderRadius: 10,
              minHeight: 44,
              color: "var(--mantine-color-plum-7)",
            }}
          >
            <IconLogout size={20} stroke={1.6} />
            <Text size="sm" fw={500}>
              {t("logout")}
            </Text>
          </UnstyledButton>
        )}
      </Stack>
      <Box h={0} />
    </Stack>
  );
}
