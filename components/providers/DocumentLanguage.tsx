"use client";

// Keeps the <html lang> attribute in sync with the active UI language so
// screen readers announce text with the correct speech synthesizer. All
// supported Bharath Reports languages (en/te/kn) are left-to-right.
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

export default function DocumentLanguage() {
  const { i18n } = useTranslation();

  useEffect(() => {
    const apply = (lng: string) => {
      document.documentElement.lang = lng || "en";
    };
    apply(i18n.language);
    i18n.on("languageChanged", apply);
    return () => {
      i18n.off("languageChanged", apply);
    };
  }, [i18n]);

  return null;
}