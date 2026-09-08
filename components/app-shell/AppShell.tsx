"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/navigation/ResponsiveNavigation.jsx (responsive
// desktop-sidebar/mobile-drawer behavior) and HealthSamurai/phr@b2f88ca3
// src/components/app-layout.tsx (patient-chart shell simplification).
// Licensed under Apache-2.0 (MediKeep) and MIT (Health Samurai);
// modified for Bharath Reports.
//
// Changes: Mantine AppShell; Next.js App Router; Blue Arrow navigation;
// no donor admin/practitioner/theme-toggle surface. This shell renders
// static UI only — it never fetches, stores, or displays medical data.
import { useEffect } from "react";
import {
  AppShell as MantineAppShell,
  Burger,
  Group,
  Drawer,
  Image,
  Text,
  Container,
  Anchor,
  useMantineColorScheme,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import DesktopSidebar, { type UserInfo } from "./DesktopSidebar";
import MobileNavigation from "./MobileNavigation";
import { BRAND } from "@/lib/theme";

export interface AppShellProps {
  children: React.ReactNode;
  /** User display info; undefined until a session exists (AU1 wires it). */
  userInfo?: UserInfo;
  onLogout?: () => void;
}

export default function AppShell({ children, userInfo, onLogout }: AppShellProps) {
  const [mobileOpen, { close: closeMobile, toggle: toggleMobile }] = useDisclosure(false);
  const { t } = useTranslation("common");
  const { setColorScheme } = useMantineColorScheme();
  // Bharath Reports is light-theme only for V1; pin it so Mantine's default
  // dark-mode media query cannot restyle the product UI.
  useEffect(() => {
    setColorScheme("light");
  }, [setColorScheme]);

  return (
    <MantineAppShell
      header={{ height: 56 }}
      navbar={{ width: 264, breakpoint: "md", collapsed: { mobile: true, desktop: false } }}
      padding="md"
      styles={{
        main: { backgroundColor: BRAND.background, minHeight: "100dvh" },
      }}
    >
      <Anchor
        component="a"
        href="#main-content"
        className="br-skip-link"
        tabIndex={1}
      >
        {t("a11y.skipToContent")}
      </Anchor>
      <MantineAppShell.Header px="md" style={{ borderBottom: `1px solid ${BRAND.border}` }}>
        <Group h="100%" justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <Burger
              opened={mobileOpen}
              onClick={toggleMobile}
              hiddenFrom="md"
              size="sm"
              aria-label={t("a11y.toggleNavigation")}
              aria-expanded={mobileOpen}
            />
            <Group gap={8} wrap="nowrap" visibleFrom="md">
              <Image src="/bharath-reports-mark.png" alt="" w={26} h={26} />
              <Text fw={700} c={BRAND.ink}>
                Bharath Reports
              </Text>
            </Group>
          </Group>
          <Group gap="sm" wrap="nowrap">
            <Text size="xs" c="dimmed" visibleFrom="sm">
              {userInfo?.displayName ?? ""}
            </Text>
          </Group>
        </Group>
      </MantineAppShell.Header>

      <MantineAppShell.Navbar p={0} visibleFrom="md" style={{ borderRight: `1px solid ${BRAND.border}` }}>
        <DesktopSidebar userInfo={userInfo} onLogout={onLogout} />
      </MantineAppShell.Navbar>

      <MantineAppShell.Main id="main-content" tabIndex={-1}>
        <Container size="xl" py="md" mih="calc(100dvh - 56px)">
          {children}
        </Container>
      </MantineAppShell.Main>

      <Drawer
        opened={mobileOpen}
        onClose={closeMobile}
        size="300"
        padding="md"
        title={null}
        aria-label={t("a11y.toggleNavigation")}
        hiddenFrom="md"
        styles={{ content: { backgroundColor: BRAND.background } }}
      >
        <MobileNavigation onClose={closeMobile} onLogout={onLogout} />
      </Drawer>
    </MantineAppShell>
  );
}
