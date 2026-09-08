"use client";

// Provider-neutral CAPTCHA (Supabase-supported Turnstile or hCaptcha; threat
// model allows either). The widget runs in the browser and its token is sent
// to Supabase Auth only — never to Vercel.
//
// Fail closed: in a production build without a configured site key the widget
// refuses to render and OTP sending is blocked. In local development without
// a key, the CAPTCHA step is skipped (the fixed-dev-OTP hook switch still
// gates delivery server-side).
import { useEffect, useRef, useState } from "react";
import { Box, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";

const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";

export interface TurnstileCaptchaProps {
  onToken: (token: string | null) => void;
  onError?: () => void;
}

export default function TurnstileCaptcha({ onToken, onError }: TurnstileCaptchaProps) {
  const { t } = useTranslation("common");
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const [failed, setFailed] = useState(false);
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const renderedRef = useRef(false);
  const tokenRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onToken, onError });
  useEffect(() => {
    callbacksRef.current = { onToken, onError };
  }, [onToken, onError]);

  useEffect(() => {
    if (!siteKey) return; // local dev without CAPTCHA: token stays null

    let cancelled = false;
    const render = () => {
      if (cancelled || !widgetRef.current || renderedRef.current) return;
      renderedRef.current = true;
      try {
        const turnstile = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
        if (!turnstile) {
          setFailed(true);
          callbacksRef.current.onToken(null);
          callbacksRef.current.onError?.();
          return;
        }
        turnstile.render(widgetRef.current, {
          sitekey: siteKey,
          theme: "light",
          action: "otp",
          callback: (token: string) => {
            tokenRef.current = token;
            callbacksRef.current.onToken(token);
          },
          "expired-callback": () => {
            tokenRef.current = null;
            callbacksRef.current.onToken(null);
          },
          "error-callback": () => {
            tokenRef.current = null;
            setFailed(true);
            callbacksRef.current.onToken(null);
            callbacksRef.current.onError?.();
          },
        });
      } catch {
        setFailed(true);
        callbacksRef.current.onToken(null);
      }
    };

    if (!document.getElementById("turnstile-script")) {
      const script = document.createElement("script");
      script.id = "turnstile-script";
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.defer = true;
      script.onload = render;
      document.head.appendChild(script);
    } else {
      render();
    }
    return () => {
      cancelled = true;
    };
  }, [siteKey]);

  if (!siteKey) {
    return null;
  }

  return (
    <Box>
      <div ref={widgetRef} />
      {failed && (
        <Text size="sm" c="red" mt="xs" role="alert">
          {t("errors.captchaFailed")}
        </Text>
      )}
    </Box>
  );
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: "light" | "dark" | "auto";
      action?: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    }
  ) => string;
}
