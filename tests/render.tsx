import { render as rtlRender } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { MantineProvider } from "@mantine/core";
import { initI18n } from "@/lib/i18n/config";
import { brandTheme } from "@/lib/theme";

export function renderWithProviders(ui: React.ReactElement) {
  return rtlRender(
    <I18nextProvider i18n={initI18n()}>
      <MantineProvider theme={brandTheme}>{ui}</MantineProvider>
    </I18nextProvider>
  );
}

export * from "@testing-library/react";
