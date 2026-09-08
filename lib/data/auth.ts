// Browser auth flows (AU1): phone OTP via Supabase Auth. No custom session
// tables, no Vercel involvement — the browser talks to Supabase Auth directly.
//
// Enumeration safety (threat T3): every failure maps to the same generic
// message; success and "no such account" are indistinguishable on screen.
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import { describeError, type AppError } from "./errors";

export type { Session, User };

export interface OtpRequestResult {
  /** Always the same generic message key (enumeration-safe). */
  key: "errors.otpGenericSent";
}

export interface OtpVerifyResult {
  ok: boolean;
  error?: AppError;
}

/** Normalize an Indian mobile input to the canonical E.164 form used by RPCs. */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return phone;
}

export function isIndianMobile(phone: string): boolean {
  return /^\+91[6-9][0-9]{9}$/.test(normalizePhone(phone));
}

/**
 * Request an OTP. NEVER throws for "unknown number": Supabase signInWithOtp
 * returns a fake success for unregistered phones, and invite-gating errors
 * (hook abort) also surface as the same generic response.
 */
export async function requestOtp(
  phone: string,
  options?: { captchaToken?: string | null; shouldCreateUser?: boolean }
): Promise<OtpRequestResult> {
  const supabase = getSupabaseBrowser();
  const normalized = normalizePhone(phone);
  try {
    await supabase.auth.signInWithOtp({
      phone: normalized,
      options: {
        captchaToken: options?.captchaToken ?? undefined,
        // Invite-only: /start (registration) allows account creation for a
        // phone that already passed the hook allowlist; /login never does.
        shouldCreateUser: options?.shouldCreateUser ?? false,
      },
    });
  } catch (err) {
    // Swallow by design: the UI shows the identical generic message.
    void err;
  }
  return { key: "errors.otpGenericSent" };
}

/** Verify OTP and return the session (or a generic failure). */
export async function verifyOtp(phone: string, code: string): Promise<OtpVerifyResult> {
  const supabase = getSupabaseBrowser();
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      phone: normalizePhone(phone),
      token: code,
      type: "sms",
    });
    if (error || !data.session) {
      const described = describeError(error, "otp_failed");
      return { ok: false, error: { ...described, key: "errors.otpGenericFailed" } };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: { code: "otp_failed", key: "errors.otpGenericFailed", cause: err, message: "otp failed" } };
  }
}

export async function getSession(): Promise<Session | null> {
  const supabase = getSupabaseBrowser();
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export async function getCurrentUser(): Promise<User | null> {
  const session = await getSession();
  return session?.user ?? null;
}

export async function signOut(): Promise<void> {
  const supabase = getSupabaseBrowser();
  await supabase.auth.signOut();
}

/** Browser-only session listener for the client shell. */
export function onAuthStateChange(callback: (session: Session | null) => void) {
  const supabase = getSupabaseBrowser();
  return supabase.auth.onAuthStateChange((_event, session) => callback(session));
}

export function requireSession(): Promise<Session> {
  return getSession().then((session) => {
    if (!session) {
      const error: AppError = {
        code: "auth_required",
        key: "errors.authRequired",
        message: "authentication required",
      };
      throw error;
    }
    return session;
  });
}
