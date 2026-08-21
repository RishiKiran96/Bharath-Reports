import type { Metadata } from "next";
import AppProviders from "@/components/providers/AppProviders";
import AppShell from "@/components/app-shell/AppShell";

export const metadata: Metadata = {
  title: "Bharath Reports — Dashboard",
};

// The authenticated product shell is client-rendered: this layout renders
// providers and static shell chrome only. It must never fetch or forward
// medical data (see tests/architecture/medical-plane.test.mjs). Session
// guarding is added by AU1 in the client components.
export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <AppProviders>
      <AppShell>{children}</AppShell>
    </AppProviders>
  );
}
