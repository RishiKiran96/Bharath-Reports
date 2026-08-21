import type { Metadata } from "next";
import AppProviders from "@/components/providers/AppProviders";

export const metadata: Metadata = {
  title: "Bharath Reports — Sign in",
};

// Auth screens share the provider stack but not the authenticated app shell.
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <AppProviders>{children}</AppProviders>;
}
