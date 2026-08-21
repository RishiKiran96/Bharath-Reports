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
import teCommon from "./locales/te/common.json";
import teNav from "./locales/te/nav.json";
import teAuth from "./locales/te/auth.json";
import teOnboarding from "./locales/te/onboarding.json";
import teFamily from "./locales/te/family.json";
import teReports from "./locales/te/reports.json";
import teSummary from "./locales/te/summary.json";
import knCommon from "./locales/kn/common.json";
import knNav from "./locales/kn/nav.json";
import knAuth from "./locales/kn/auth.json";
import knOnboarding from "./locales/kn/onboarding.json";
import knFamily from "./locales/kn/family.json";
import knReports from "./locales/kn/reports.json";
import knSummary from "./locales/kn/summary.json";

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
        en: { common: enCommon, nav: enNav, auth: enAuth, onboarding: enOnboarding, family: enFamily, reports: enReports, summary: enSummary },
        te: { common: teCommon, nav: teNav, auth: teAuth, onboarding: teOnboarding, family: teFamily, reports: teReports, summary: teSummary },
        kn: { common: knCommon, nav: knNav, auth: knAuth, onboarding: knOnboarding, family: knFamily, reports: knReports, summary: knSummary },
      },
      lng: DEFAULT_LANGUAGE,
      fallbackLng: "en",
      supportedLngs: SUPPORTED_LANGUAGES,
      defaultNS: "common",
      interpolation: { escapeValue: false },
      returnNull: false,
      // Missing keys must fail the I18N1 completeness test, so the default
      // English namespace always answers; other languages fall back to en.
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
