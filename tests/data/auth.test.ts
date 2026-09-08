import { beforeEach, describe, expect, it } from "vitest";
import { _setSupabaseBrowserForTests } from "@/lib/supabase/browser";
import { createMockSupabase, type MockSupabase } from "../mocks/supabase";
import {
  isIndianMobile,
  normalizePhone,
  requestOtp,
  verifyOtp,
} from "@/lib/data/auth";

let mock: MockSupabase;

beforeEach(() => {
  mock = createMockSupabase();
  _setSupabaseBrowserForTests(mock as never);
});

describe("isIndianMobile", () => {
  it("accepts canonical E.164 and normalizes 10-digit numbers", () => {
    expect(isIndianMobile("+91 98765 43210")).toBe(true);
    expect(isIndianMobile("9876543210")).toBe(true);
    expect(isIndianMobile("+91 78765 43210")).toBe(true);
    expect(isIndianMobile("1234567890")).toBe(false); // must start 6-9
    expect(isIndianMobile("+91 98765 4321")).toBe(false);
  });
});

describe("normalizePhone", () => {
  it("returns the canonical E.164 form used by both OTP and invite RPCs", () => {
    expect(normalizePhone("98765 43210")).toBe("+919876543210");
    expect(normalizePhone("+91 98765 43210")).toBe("+919876543210");
    expect(normalizePhone("invalid")).toBe("invalid");
  });
});

describe("requestOtp (enumeration-safe)", () => {
  it("returns the identical generic result when Auth errors", async () => {
    mock.auth.signInWithOtp.mockRejectedValueOnce(new Error("boom"));
    const result = await requestOtp("+919876543210", { captchaToken: "t" });
    expect(result.key).toBe("errors.otpGenericSent");
  });

  it("passes captcha + login mode (no account creation) to Auth", async () => {
    mock.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    await requestOtp("9876543210", { captchaToken: "tok", shouldCreateUser: false });
    expect(mock.auth.signInWithOtp).toHaveBeenCalledWith({
      phone: "+919876543210",
      options: { captchaToken: "tok", shouldCreateUser: false },
    });
  });

  it("requests account creation only in register mode", async () => {
    mock.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    await requestOtp("9876543210", { shouldCreateUser: true });
    expect(mock.auth.signInWithOtp).toHaveBeenCalledWith({
      phone: "+919876543210",
      options: { captchaToken: undefined, shouldCreateUser: true },
    });
  });
});

describe("verifyOtp (generic failures)", () => {
  it("maps every Auth failure to the same generic message", async () => {
    mock.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Token has expired or is invalid", status: 400 },
    });
    const bad = await verifyOtp("+919876543210", "000000");
    expect(bad.ok).toBe(false);
    expect(bad.error?.key).toBe("errors.otpGenericFailed");

    mock.auth.verifyOtp.mockRejectedValueOnce(new Error("network down"));
    const down = await verifyOtp("+919876543210", "000000");
    expect(down.ok).toBe(false);
    expect(down.error?.key).toBe("errors.otpGenericFailed");
  });

  it("succeeds when a session is returned", async () => {
    mock.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: { access_token: "a" } },
      error: null,
    });
    const ok = await verifyOtp("+919876543210", "123456");
    expect(ok.ok).toBe(true);
  });
});
