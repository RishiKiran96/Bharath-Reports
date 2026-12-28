// Server wrapper: force-dynamic so /admin is never statically prerendered and
// admin API responses remain uncached in the browser.
import type { Metadata } from "next";
import AdminView from "./admin-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Control Centre · Bharath Reports",
  description: "Internal operations dashboard for Bharath Reports.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <AdminView />;
}
