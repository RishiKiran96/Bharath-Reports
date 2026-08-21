import type { Metadata } from "next";
import AppProviders from "@/components/providers/AppProviders";
import AuthShell from "@/components/app-shell/AuthShell";

export const metadata: Metadata = {
  title: "Bharath Reports — Dashboard",
};

// The authenticated product shell is client-rendered: this layout renders
// providers and the client session gate only. It must never fetch or forward
// medical data (see tests/architecture/medical-plane.test.mjs).
export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AppProviders>
      <AuthShell>{children}</AuthShell>
    </AppProviders>
  );
}
