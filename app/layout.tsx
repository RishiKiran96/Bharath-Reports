import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bharath Reports",
  description: "A simple, organised home for your family's health records.",
  other: { "codex-preview": "development" },
  icons: { icon: "/bharath-reports-mark.png", shortcut: "/bharath-reports-mark.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
