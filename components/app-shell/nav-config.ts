// Blue Arrow navigation model.
//
// Behavior adapted from afairgiant/MediKeep@0638d50
// (frontend/src/components/navigation/*) and HealthSamurai/phr@b2f88ca3
// (src/components/app-sidebar.tsx); both donors are referenced in
// docs/plan/UPSTREAM-REUSE-PLAN.md §7.1. Donor navigation items, admin and
// practitioner sections are replaced with the Blue Arrow set below.
import type { Icon as TablerIconType } from "@tabler/icons-react";
import {
  IconLayoutDashboard,
  IconSearch,
  IconFileDownload,
  IconHelpCircle,
  IconSettings,
} from "@tabler/icons-react";

export interface NavItem {
  id: string;
  /** i18next key inside the `nav` namespace. */
  labelKey: string;
  href: string;
  icon: TablerIconType;
  /** Exact pathname match instead of prefix match. */
  exact?: boolean;
}

export interface NavSection {
  id: string;
  /** i18next key inside the `nav` namespace (`nav.section.*`). */
  titleKey?: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "records",
    titleKey: "section.records",
    items: [
      { id: "dashboard", labelKey: "dashboard", href: "/dashboard", icon: IconLayoutDashboard, exact: true },
      { id: "search", labelKey: "search", href: "/search", icon: IconSearch },
      { id: "export", labelKey: "export", href: "/export", icon: IconFileDownload },
    ],
  },
  {
    id: "account",
    titleKey: "section.account",
    items: [
      { id: "help", labelKey: "help", href: "/help", icon: IconHelpCircle },
      { id: "settings", labelKey: "settings", href: "/settings", icon: IconSettings },
    ],
  },
];
