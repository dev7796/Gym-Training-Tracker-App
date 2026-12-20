// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requestPasswordResetAction = vi.fn();
const updatePasswordAction = vi.fn();
vi.mock("@/actions/auth", () => ({
  requestPasswordResetAction: (input: unknown) => requestPasswordResetAction(input),
  updatePasswordAction: (input: unknown) => updatePasswordAction(input),
}));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ onSuccess }: { onSuccess: (token: string) => void }) => (
    <button type="button" onClick={() => onSuccess("test-token")}>
      pass captcha
    </button>
  ),
}));

vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
const { PasswordForms } = await import("@/app/(auth)/password-forms");

beforeEach(() => {
  requestPasswordResetAction.mockResolvedValue({ ok: true, data: undefined });
  updatePasswordAction.mockResolvedValue({ ok: true, data: { redirectTo: "/trainee" } });
});

describe("PasswordForms request mode", () => {
  it("shows the neutral confirmation after a successful request", async () => {
    render(<PasswordForms mode="request" />);
    await userEvent.type(screen.getByLabelText("Email"), "ana@example.test");
    await userEvent.click(screen.getByRole("button", { name: "pass captcha" }));
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    await waitFor(() =>
      expect(requestPasswordResetAction).toHaveBeenCalledWith({ email: "ana@example.test", captchaToken: "test-token" }),
    );
    expect(await screen.findByText(/a reset link is on its way/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reset link" })).not.toBeInTheDocument();
  });

  it("keeps the form and resets the captcha on failure", async () => {
    requestPasswordResetAction.mockResolvedValue({ ok: false, error: "Try again", fieldErrors: { email: ["Enter a valid email."] } });
    render(<PasswordForms mode="request" />);
    await userEvent.type(screen.getByLabelText("Email"), "bad");
    await userEvent.click(screen.getByRole("button", { name: "pass captcha" }));
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Enter a valid email.")).toBeInTheDocument();
    expect(requestPasswordResetAction.mock.calls[0][0]).toMatchObject({ captchaToken: "test-token" });

    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await waitFor(() => expect(requestPasswordResetAction).toHaveBeenCalledTimes(2));
    expect(requestPasswordResetAction.mock.calls[1][0]).toMatchObject({ captchaToken: undefined });
  });

  it("shows a pending label while sending", async () => {
    let finish: (value: unknown) => void = () => {};
    requestPasswordResetAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<PasswordForms mode="request" />);
    await userEvent.type(screen.getByLabelText("Email"), "ana@example.test");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("button", { name: "Sending..." })).toBeDisabled();
    finish({ ok: true, data: undefined });
    await screen.findByText(/a reset link is on its way/);
  });
});

describe("PasswordForms update mode", () => {
  it("pushes to the redirect after saving a new password", async () => {
    render(<PasswordForms mode="update" />);
    await userEvent.type(screen.getByLabelText("New password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Save password" }));

    await waitFor(() => expect(updatePasswordAction).toHaveBeenCalledWith({ password: "password123" }));
    expect(router.push).toHaveBeenCalledWith("/trainee");
    expect(router.refresh).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Password updated");
  });

  it("shows field errors and does not redirect when the update fails", async () => {
    updatePasswordAction.mockResolvedValue({ ok: false, error: "Weak", fieldErrors: { password: ["Too short."] } });
    render(<PasswordForms mode="update" />);
    await userEvent.type(screen.getByLabelText("New password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Save password" }));

    expect(await screen.findByText("Too short.")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("shows a pending label while saving", async () => {
    let finish: (value: unknown) => void = () => {};
    updatePasswordAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<PasswordForms mode="update" />);
    await userEvent.type(screen.getByLabelText("New password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Save password" }));
    expect(await screen.findByRole("button", { name: "Saving..." })).toBeDisabled();
    finish({ ok: true, data: { redirectTo: "/trainee" } });
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });
});
