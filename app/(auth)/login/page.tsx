"use client";

// Sign-in page (UI1/AU2). Phone OTP via Supabase Auth; invite acceptance via
// the reviewed app_accept_invite RPC when ?invite=<token> is present.
// The same generic failure surface is used for every error path.
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, Stack, Title, Text, Alert, Image, Center, Container } from "@mantine/core";
import { useTranslation } from "react-i18next";
import PhoneOtpForm from "@/components/auth/PhoneOtpForm";
import { acceptInvite, listMyMemberships } from "@/lib/data/families";
import { getMyProfile } from "@/lib/data/onboarding";
import { BRAND } from "@/lib/theme";

function LoginContent() {
  const { t } = useTranslation(["auth", "common"]);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [inviteError, setInviteError] = useState<string | null>(null);

  const mode = searchParams.get("mode") === "register" ? "register" : "login";
  const inviteToken = searchParams.get("invite");
  const otpDisabled = process.env.NEXT_PUBLIC_OTP_DISABLED === "1";

  const continueAfterAuth = useCallback(async () => {
    // The invite token is accepted only after Supabase Auth has verified the
    // phone: app_accept_invite rechecks the signed phone claim server-side.
    if (inviteToken) {
      const accepted = await acceptInvite(inviteToken).catch(() => false);
      if (!accepted) {
        setInviteError(t("inviteInvalid"));
        return;
      }
    }
    const me = await getMyProfile().catch(() => null);
    if (!me || !me.onboarded_at) {
      router.replace("/onboarding");
      return;
    }
    router.replace("/dashboard");
  }, [inviteToken, router, t]);

  // If a session already exists, skip the OTP form.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const memberships = await listMyMemberships().catch(() => []);
      const profile = await getMyProfile().catch(() => null);
      if (cancelled) return;
      if (memberships.length > 0 || profile?.onboarded_at) {
        await continueAfterAuth();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [continueAfterAuth]);

  return (
    <Container size={420} py="xl">
      <Card withBorder radius="xl" p="xl" shadow="sm" style={{ backgroundColor: BRAND.background }}>
        <Stack gap="lg">
          <Center>
            <Image src="/bharath-reports-mark.png" alt="" w={56} h={56} />
          </Center>
          <Stack gap={4} align="center">
            <Title order={2} ta="center">
              {mode === "register" ? t("registerTitle") : t("loginTitle")}
            </Title>
            <Text size="sm" c="dimmed" ta="center">
              {mode === "register" ? t("registerSubtitle") : t("loginSubtitle")}
            </Text>
          </Stack>

          {otpDisabled && <Alert color="plum">{t("otpDisabled")}</Alert>}
          {inviteError && <Alert color="red">{inviteError}</Alert>}

          {!otpDisabled && <PhoneOtpForm mode={mode} onVerified={() => void continueAfterAuth()} />}

          <Text size="xs" c="dimmed" ta="center">
            {t("common:privacy.notGovernment")}
          </Text>
        </Stack>
      </Card>
    </Container>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginContent />
    </Suspense>
  );
}
