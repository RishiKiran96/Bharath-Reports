import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bharath Reports",
  description: "A simple, organised home for your family's health records.",
  icons: { icon: "/namaste-fold.svg", shortcut: "/namaste-fold.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
