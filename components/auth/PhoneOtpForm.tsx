"use client";

// Blue Arrow-native phone/OTP form (UI1). MediKeep/Health Samurai donor auth
// is explicitly excluded by the reuse plan: no username/password, Google OAuth
// or donor sessions. Supabase Auth owns OTP; this form only forwards input.
//
// Enumeration safety: the "code sent" message is identical whether the number
// exists, is allowlisted, or not (threat T3). No medical data is involved.
import { useState } from "react";
import { Stack, TextInput, Button, Text, Alert, Anchor, Group } from "@mantine/core";
import { IconShieldCheck } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import TurnstileCaptcha from "./TurnstileCaptcha";
import { isIndianMobile, requestOtp, verifyOtp } from "@/lib/data/auth";
import { describeError } from "@/lib/data/errors";

export interface PhoneOtpFormProps {
  /** Registration mode creates the account for allowlisted numbers (/start). */
  mode: "login" | "register";
  /** Called with the verified E.164 phone after successful OTP verification. */
  onVerified: (phone: string) => void;
}

type Step = "phone" | "code";

export default function PhoneOtpForm({ mode, onVerified }: PhoneOtpFormProps) {
  const { t } = useTranslation(["common", "auth"]);
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);

  const phoneValid = isIndianMobile(phone);
  const captchaRequired = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await requestOtp(phone, {
        captchaToken,
        shouldCreateUser: mode === "register",
      });
      setSentMessage(t(result.key));
      setStep("code");
    } catch {
      // requestOtp never throws; defensive only.
      setSentMessage(t("errors.otpGenericSent"));
      setStep("code");
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await verifyOtp(phone, code.trim());
      if (result.ok) {
        onVerified(phone);
      } else {
        setAttempts((n) => n + 1);
        setError(t(result.error?.key ?? "errors.otpGenericFailed"));
      }
    } catch (err) {
      const described = describeError(err, "otp_failed");
      setError(t(described.key === "errors.otp_failed" ? "errors.otpGenericFailed" : described.key));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap="md">
      {step === "phone" ? (
        <>
          <TextInput
            label={t("auth:phoneLabel")}
            description={t("auth:phoneHint")}
            placeholder="+91 98765 43210"
            value={phone}
            onChange={(e) => setPhone(e.currentTarget.value)}
            inputMode="tel"
            autoComplete="tel"
            error={phone.length > 0 && !phoneValid ? t("auth:phoneInvalid") : undefined}
            aria-label={t("auth:phoneLabel")}
          />
          <TurnstileCaptcha onToken={setCaptchaToken} />
          <Button
            fullWidth
            loading={busy}
            disabled={!phoneValid || (captchaRequired && !captchaToken) || attempts >= 5}
            onClick={() => void sendCode()}
          >
            {t("auth:sendCode")}
          </Button>
          {mode === "register" && (
            <Text size="sm" c="dimmed">
              {t("auth:registerNote")}
            </Text>
          )}
        </>
      ) : (
        <>
          <Alert color="plum" icon={<IconShieldCheck size={16} />} radius="lg">
            {sentMessage ?? t("errors.otpGenericSent")}
          </Alert>
          <TextInput
            label={t("auth:codeLabel")}
            placeholder="••••••"
            value={code}
            onChange={(e) => setCode(e.currentTarget.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            maxLength={6}
            error={error ?? undefined}
            aria-label={t("auth:codeLabel")}
          />
          <Button fullWidth loading={busy} disabled={code.trim().length !== 6} onClick={() => void submitCode()}>
            {t("auth:verify")}
          </Button>
          <Group justify="space-between" w="100%">
            <Anchor component="button" type="button" size="sm" onClick={() => setStep("phone")}>
              {t("auth:changeNumber")}
            </Anchor>
            <Anchor
              component="button"
              type="button"
              size="sm"
              disabled={busy || attempts >= 5}
              onClick={() => void sendCode()}
            >
              {t("auth:resendCode")}
            </Anchor>
          </Group>
        </>
      )}
    </Stack>
  );
}
