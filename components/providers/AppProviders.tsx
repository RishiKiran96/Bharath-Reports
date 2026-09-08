"use client";

// Client-only provider stack for the authenticated product and auth screens.
// Mounted per route group ((app) and (auth)); the public marketing page is
// deliberately NOT wrapped, so the landing page renders exactly as before.
//
// The Mantine integration follows the MediKeep Mantine setup (adapted);
// every component below is client-only and never fetches medical data.
import { I18nextProvider } from "react-i18next";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";

import { brandTheme } from "@/lib/theme";
import { initI18n } from "@/lib/i18n/config";
import DocumentLanguage from "./DocumentLanguage";

const i18n = initI18n();

export default function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <MantineProvider theme={brandTheme}>
        <DocumentLanguage />
        <Notifications position="top-center" />
        {children}
      </MantineProvider>
    </I18nextProvider>
  );
}
