import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { _setSupabaseBrowserForTests } from "@/lib/supabase/browser";
import { createMockSupabase, type MockSupabase } from "../mocks/supabase";
import { renderWithProviders } from "../render";
import PhoneOtpForm from "@/components/auth/PhoneOtpForm";

let mock: MockSupabase;

beforeEach(() => {
  mock = createMockSupabase();
  _setSupabaseBrowserForTests(mock as never);
});

describe("PhoneOtpForm", () => {
  it("validates Indian mobile numbers before sending", async () => {
    const user = userEvent.setup();
    renderWithProviders(<PhoneOtpForm mode="login" onVerified={() => {}} />);

    const input = screen.getByLabelText(/Mobile number/i);
    await user.type(input, "12345");
    const send = screen.getByRole("button", { name: /Send verification code/i });
    expect(send).toBeDisabled();

    await user.clear(input);
    await user.type(input, "9876543210");
    expect(send).toBeEnabled();
  });

  it("shows the identical generic message after requesting a code", async () => {
    mock.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    const user = userEvent.setup();
    renderWithProviders(<PhoneOtpForm mode="login" onVerified={() => {}} />);

    await user.type(screen.getByLabelText(/Mobile number/i), "9876543210");
    await user.click(screen.getByRole("button", { name: /Send verification code/i }));

    await waitFor(() => {
      expect(screen.getByText(/verification code has been sent/i)).toBeInTheDocument();
    });
    // The generic message appears even though Auth "succeeded": identical for
    // registered/unknown/allowlisted numbers by design.
  });

  it("never reveals the Auth error on failed verification", async () => {
    mock.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    mock.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { message: "Token has expired or is invalid" },
    });
    const user = userEvent.setup();
    renderWithProviders(<PhoneOtpForm mode="login" onVerified={() => {}} />);

    await user.type(screen.getByLabelText(/Mobile number/i), "9876543210");
    await user.click(screen.getByRole("button", { name: /Send verification code/i }));
    await user.type(screen.getByLabelText(/Verification code/i), "000000");
    await user.click(screen.getByRole("button", { name: /Verify and continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/That code did not work/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Token has expired/)).not.toBeInTheDocument();
  });

  it("calls onVerified with the phone after a successful OTP", async () => {
    mock.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    mock.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: { access_token: "x" } },
      error: null,
    });
    const onVerified = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<PhoneOtpForm mode="register" onVerified={onVerified} />);

    await user.type(screen.getByLabelText(/Mobile number/i), "9876543210");
    await user.click(screen.getByRole("button", { name: /Send verification code/i }));
    await user.type(screen.getByLabelText(/Verification code/i), "123456");
    await user.click(screen.getByRole("button", { name: /Verify and continue/i }));

    // The form reports the phone as typed; normalization happens at request time.
    await waitFor(() => expect(onVerified).toHaveBeenCalledWith("9876543210"));
  });

  it("keeps the code input numeric and max 6 digits", async () => {
    mock.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
    const user = userEvent.setup();
    renderWithProviders(<PhoneOtpForm mode="login" onVerified={() => {}} />);

    await user.type(screen.getByLabelText(/Mobile number/i), "9876543210");
    await user.click(screen.getByRole("button", { name: /Send verification code/i }));

    const code = screen.getByLabelText(/Verification code/i);
    fireEvent.change(code, { target: { value: "12a3456789" } });
    expect((code as HTMLInputElement).value).toBe("123456");
  });
});
