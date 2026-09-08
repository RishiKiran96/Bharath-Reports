"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/navigation/MobileNavigation.jsx.
// Licensed under Apache-2.0; modified for Bharath Reports.
//
// Changes: Next.js App Router; Blue Arrow nav sections; no theme toggle or
// admin/practitioner items; brand styling; 44px touch targets.
import { usePathname, useRouter } from "next/navigation";
import { Stack, Group, Text, Divider, UnstyledButton, Image, Box } from "@mantine/core";
import { IconX, IconLogout } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { NAV_SECTIONS, type NavItem } from "./nav-config";
import LanguageSwitcher from "@/components/ui/LanguageSwitcher";
import { BRAND } from "@/lib/theme";

export interface MobileNavigationProps {
  onClose: () => void;
  onLogout?: () => void;
}

function isCurrentPath(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  if (item.href === "/dashboard") return pathname === "/dashboard";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export default function MobileNavigation({ onClose, onLogout }: MobileNavigationProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useTranslation(["nav", "common"]);

  const handleNavigation = (href: string) => {
    router.push(href);
    onClose();
  };

  return (
    <Stack h="100%" justify="space-between" gap="md">
      <Stack gap="md">
        <Group justify="space-between" px="sm" pt="xs">
          <Group gap="xs">
            <Image src="/bharath-reports-mark.png" alt="" w={28} h={28} />
            <Text fw={700} c={BRAND.ink} size="lg">
              {t("common:appName")}
            </Text>
          </Group>
          <UnstyledButton onClick={onClose} aria-label={t("common:actions.close")} p={8}>
            <IconX size={20} />
          </UnstyledButton>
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
                const active = isCurrentPath(pathname, item);
                return (
                  <UnstyledButton
                    key={item.id}
                    onClick={() => handleNavigation(item.href)}
                    aria-current={active ? "page" : undefined}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "14px 16px",
                      borderRadius: 10,
                      minHeight: 48,
                      color: active ? BRAND.plum : "var(--mantine-color-plum-6)",
                      backgroundColor: active ? BRAND.surface : "transparent",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <item.icon size={20} stroke={1.6} />
                    <Text size="sm">{t(item.labelKey)}</Text>
                  </UnstyledButton>
                );
              })}
            </Stack>
          ))}
        </Box>
      </Stack>

      <Stack gap="sm" px="sm" pb="md">
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm" fw={500}>
            {t("language")}
          </Text>
          <LanguageSwitcher />
        </Group>
        {onLogout && (
          <UnstyledButton
            onClick={onLogout}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "14px 16px",
              borderRadius: 10,
              minHeight: 48,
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
    </Stack>
  );
}
