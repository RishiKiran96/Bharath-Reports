import type { Metadata, Viewport } from "next";
import "./globals.css";

// PWA shell (PW1): the installed app opens on the non-sensitive sign-in shell
// (/login) and never persists authenticated or medical data to browser storage.
// There is deliberately NO service worker or runtime cache (see
// tests/architecture/pwa-shell.test.mjs and the medical-plane test).
export const metadata: Metadata = {
  title: "Bharath Reports",
  description: "A simple, organised home for your family's health records.",
  applicationName: "Bharath Reports",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Bharath Reports",
    statusBarStyle: "default",
  },
  other: { "codex-preview": "development" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/icons/icon-192.png",
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#5D494E",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
