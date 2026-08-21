// Normalized error surface for browser data access.
//
// Auth failures must stay generic on screen: the UI never reveals whether a
// phone number is registered or allowlisted (threat T3). Data errors map to
// stable message keys consumed through i18n.

export type ErrorCode =
  | "auth_required"
  | "otp_failed"
  | "otp_expired"
  | "rate_limited"
  | "denied"
  | "not_found"
  | "deletion_in_progress"
  | "already_exists"
  | "invalid_input"
  | "network"
  | "reauthenticate"
  | "unknown";

export interface AppError {
  code: ErrorCode;
  /** i18n key under the `errors` namespace (filled by the UI layer). */
  key: string;
  /** Original error; never shown to users. */
  cause?: unknown;
  /** Log-safe description without medical values. */
  message: string;
}

function postgrestCode(err: { code?: string; message?: string }): ErrorCode {
  switch (err.code) {
    case "42501":
      return "denied";
    case "P0002":
      return "not_found";
    case "23505":
      return "already_exists";
    case "22023":
      return "invalid_input";
    case "429":
      return "rate_limited";
    default:
      return "unknown";
  }
}

export function describeError(err: unknown, fallback: ErrorCode = "unknown"): AppError {
  if (err && typeof err === "object" && (err as { code?: string }).code) {
    const e = err as { code?: string; message?: string };
    const code = postgrestCode(e);
    return { code, key: `errors.${code}`, cause: err, message: e.message ?? code };
  }
  if (err instanceof TypeError || (err && /fetch|network/i.test(String(err)))) {
    return { code: "network", key: "errors.network", cause: err, message: "network error" };
  }
  return { code: fallback, key: `errors.${fallback}`, cause: err, message: String(err) };
}

export function isAppError(err: unknown): err is AppError {
  return !!err && typeof err === "object" && "key" in (err as object);
}

/** The same generic message whether a phone can sign in or not (T3). */
export const GENERIC_OTP_SENT_KEY = "errors.otpGenericSent";
export const GENERIC_OTP_FAILED_KEY = "errors.otpGenericFailed";
