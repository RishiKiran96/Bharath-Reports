// Bharath Reports i18n configuration.
//
// Framework adapted from afairgiant/MediKeep@0638d50 (frontend/src/i18n/config.ts),
// licensed under Apache-2.0. Namespaces and strings are Blue Arrow text:
// English adapted, Telugu and Kannada are new and require human review before
// real-data launch (I18N1).
import i18next from "i18next";
import { initReactI18next } from "react-i18next";

import enCommon from "./locales/en/common.json";
import enNav from "./locales/en/nav.json";
import enAuth from "./locales/en/auth.json";
import enOnboarding from "./locales/en/onboarding.json";
import enFamily from "./locales/en/family.json";
import enReports from "./locales/en/reports.json";
import enSummary from "./locales/en/summary.json";
import enSettings from "./locales/en/settings.json";
import enExport from "./locales/en/export.json";
import enHelp from "./locales/en/help.json";
import teCommon from "./locales/te/common.json";
import teNav from "./locales/te/nav.json";
import teAuth from "./locales/te/auth.json";
import teOnboarding from "./locales/te/onboarding.json";
import teFamily from "./locales/te/family.json";
import teReports from "./locales/te/reports.json";
import teSummary from "./locales/te/summary.json";
import teSettings from "./locales/te/settings.json";
import knCommon from "./locales/kn/common.json";
import knNav from "./locales/kn/nav.json";
import knAuth from "./locales/kn/auth.json";
import knOnboarding from "./locales/kn/onboarding.json";
import knFamily from "./locales/kn/family.json";
import knReports from "./locales/kn/reports.json";
import knSummary from "./locales/kn/summary.json";
import knSettings from "./locales/kn/settings.json";

export const SUPPORTED_LANGUAGES = ["en", "te", "kn"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: SupportedLanguage = "en";

// The single non-medical browser-storage key the product uses (language
// preference). The architecture test allowlists exactly this key; do not add
// other persistence without updating tests/architecture/medical-plane.test.mjs.
export const LANGUAGE_STORAGE_KEY = "bharath.language";

export function isSupportedLanguage(value: string | null | undefined): value is SupportedLanguage {
  return !!value && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

export function initI18n(): typeof i18next {
  if (!i18next.isInitialized) {
    void i18next.use(initReactI18next).init({
      resources: {
        en: { common: enCommon, nav: enNav, auth: enAuth, onboarding: enOnboarding, family: enFamily, reports: enReports, summary: enSummary, settings: enSettings, export: enExport, help: enHelp },
        te: { common: teCommon, nav: teNav, auth: teAuth, onboarding: teOnboarding, family: teFamily, reports: teReports, summary: teSummary, settings: teSettings },
        kn: { common: knCommon, nav: knNav, auth: knAuth, onboarding: knOnboarding, family: knFamily, reports: knReports, summary: knSummary, settings: knSettings },
      },
      lng: DEFAULT_LANGUAGE,
      fallbackLng: "en",
      supportedLngs: SUPPORTED_LANGUAGES,
      defaultNS: "common",
      interpolation: { escapeValue: false },
      returnNull: false,
      // English is the deliberate fallback while Telugu/Kannada text receives
      // human review; do not represent fallback coverage as translated legal
      // or consent content at a real-data launch.
      fallbackNS: "common",
    });
    if (typeof window !== "undefined") {
      try {
        const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (isSupportedLanguage(stored)) {
          void i18next.changeLanguage(stored);
        }
      } catch {
        // Storage unavailable (private mode); keep English.
      }
    }
  }
  return i18next;
}
