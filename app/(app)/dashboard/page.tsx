"use client";

import PageHeader from "@/components/ui/PageHeader";
import EmptyState from "@/components/ui/EmptyState";
import { IconLayoutDashboard } from "@tabler/icons-react";

// Static placeholder: proves the UP1 client shell renders inside the
// authenticated route group without any medical data. The real dashboard
// (VF1) replaces this page with family cards and person selection.
export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" icon={IconLayoutDashboard} backHref="/" backLabel="Home" />
      <EmptyState
        emoji="🏛️"
        title="Your family health home"
        message="Sign-in, onboarding and records arrive in the next waves. Nothing here yet — and no medical data is ever processed by this page."
      />
    </>
  );
}
