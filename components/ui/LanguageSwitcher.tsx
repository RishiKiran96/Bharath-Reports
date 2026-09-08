"use client";

// Adapted from afairgiant/MediKeep@0638d50,
// frontend/src/components/shared/LanguageSwitcher.tsx (Mantine version),
// and the i18n framework in frontend/src/i18n/config.ts.
// Licensed under Apache-2.0; modified for Bharath Reports.
//
// Changes: Blue Arrow languages (EN/TE/KN); Mantine SegmentedControl; the
// single non-medical localStorage key `bharath.language` is the only
// persistent browser storage used by the product UI.
import { useState } from "react";
import { SegmentedControl, type SegmentedControlProps } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  DEFAULT_LANGUAGE,
  isSupportedLanguage,
  LANGUAGE_STORAGE_KEY,
  type SupportedLanguage,
} from "@/lib/i18n/config";

const OPTIONS: { value: SupportedLanguage; label: string }[] = [
  { value: "en", label: "EN" },
  { value: "te", label: "తెలుగు" },
  { value: "kn", label: "ಕನ್ನಡ" },
];

function readStoredLanguage(): SupportedLanguage {
  if (typeof window === "undefined") return DEFAULT_LANGUAGE;
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isSupportedLanguage(stored)) return stored;
  } catch {
    // Storage can be unavailable (private mode); fall back to English.
  }
  return DEFAULT_LANGUAGE;
}

export interface LanguageSwitcherProps
  extends Omit<SegmentedControlProps, "value" | "data" | "onChange"> {
  /** Controlled value (defaults to internal state synced with storage). */
  value?: SupportedLanguage;
  /** Controlled change callback (receives the new language value). */
  onChange?: (value: string) => void;
}

export default function LanguageSwitcher(props: LanguageSwitcherProps) {
  const { t, i18n } = useTranslation(["nav", "common"]);
  const [internal, setInternal] = useState<SupportedLanguage>(readStoredLanguage);
  const controlled = props.value !== undefined;
  const value = controlled ? props.value : internal;

  const handleChange = (next: string) => {
    if (!isSupportedLanguage(next)) return;
    if (!controlled) setInternal(next);
    void i18n.changeLanguage(next);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); language simply stays in memory.
    }
    props.onChange?.(next);
  };

  return (
    <SegmentedControl
      {...props}
      size="xs"
      value={value}
      data={OPTIONS}
      onChange={handleChange}
      aria-label={t("nav:language")}
    />
  );
}
