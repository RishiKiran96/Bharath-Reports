"use client";

// Client-only session gate for the authenticated shell (AU1).
//
// All session/profile checks happen in the browser against Supabase Auth /
// the public schema. No Vercel server code touches sessions or profiles.
// Route hiding here is UX only; RLS remains the security boundary.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import AppShell from "./AppShell";
import type { UserInfo } from "./DesktopSidebar";
import LoadingState from "@/components/ui/LoadingState";
import { getSession, signOut, type Session } from "@/lib/data/auth";
import { getMyProfile } from "@/lib/data/onboarding";
import type { Profile } from "@/lib/domain/types";

type GateState = "checking" | "authenticated" | "redirecting";

export default function AuthShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { t } = useTranslation("auth");
  const [state, setState] = useState<GateState>("checking");
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const current = await getSession();
        if (cancelled) return;
        if (!current) {
          setState("redirecting");
          router.replace("/login");
          return;
        }
        setSession(current);
        const me = await getMyProfile().catch(() => null);
        if (cancelled) return;
        setProfile(me);
        if (me && !me.onboarded_at) {
          setState("redirecting");
          router.replace("/onboarding");
          return;
        }
        setState("authenticated");
      } catch {
        if (!cancelled) {
          setState("redirecting");
          router.replace("/login");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleLogout = useCallback(async () => {
    await signOut();
    router.replace("/login");
  }, [router]);

  if (state !== "authenticated" || !session) {
    return <LoadingState message={t("sessionChecking")} />;
  }

  const userInfo: UserInfo | undefined = profile
    ? { displayName: profile.display_name || session.user.phone || "", roleLabel: undefined }
    : undefined;

  return (
    <AppShell userInfo={userInfo} onLogout={handleLogout}>
      {children}
    </AppShell>
  );
}
