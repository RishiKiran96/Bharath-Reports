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

export default function LanguageSwitcher(props: Omit<SegmentedControlProps, "value" | "data" | "onChange">) {
  const { i18n } = useTranslation();
  const [value, setValue] = useState<SupportedLanguage>(readStoredLanguage);

  const handleChange = (next: string) => {
    if (!isSupportedLanguage(next)) return;
    setValue(next);
    void i18n.changeLanguage(next);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); language simply stays in memory.
    }
  };

  return (
    <SegmentedControl
      {...props}
      size="xs"
      value={value}
      data={OPTIONS}
      onChange={handleChange}
      aria-label="Language"
    />
  );
}
