// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const logInAction = vi.fn();
vi.mock("@/actions/auth", () => ({ logInAction: (input: unknown) => logInAction(input) }));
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
const { LoginForm } = await import("@/app/(auth)/login/login-form");

async function fillAndSubmit() {
  await userEvent.type(screen.getByLabelText("Email"), "ana@example.test");
  await userEvent.type(screen.getByLabelText("Password"), "password123");
  await userEvent.click(screen.getByRole("button", { name: "pass captcha" }));
  await userEvent.click(screen.getByRole("button", { name: "Log in" }));
}

beforeEach(() => {
  logInAction.mockResolvedValue({ ok: true, data: { redirectTo: "/trainee" } });
});

describe("LoginForm", () => {
  it("submits credentials with the captcha token and refreshes after success", async () => {
    render(<LoginForm linkError={false} />);
    await fillAndSubmit();
    await waitFor(() =>
      expect(logInAction).toHaveBeenCalledWith({ email: "ana@example.test", password: "password123", captchaToken: "test-token" }),
    );
    expect(router.push).toHaveBeenCalledWith("/trainee");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("follows ?next= when it stays inside the user's own area", async () => {
    render(<LoginForm linkError={false} next="/trainee/progress" />);
    await fillAndSubmit();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainee/progress"));
  });

  it("follows ?next= when it equals the home exactly", async () => {
    render(<LoginForm linkError={false} next="/trainee" />);
    await fillAndSubmit();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainee"));
  });

  it("ignores a next outside the user's area (another role)", async () => {
    render(<LoginForm linkError={false} next="/trainer/x" />);
    await fillAndSubmit();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainee"));
  });

  it("ignores a protocol-relative open-redirect next", async () => {
    render(<LoginForm linkError={false} next="//evil.example" />);
    await fillAndSubmit();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainee"));
  });

  it("ignores an absolute-url open-redirect next", async () => {
    render(<LoginForm linkError={false} next="https://evil.example" />);
    await fillAndSubmit();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainee"));
  });

  it("shows field errors and resets the captcha on failure", async () => {
    logInAction.mockResolvedValue({ ok: false, error: "Wrong", fieldErrors: { email: ["Check your email."], password: ["Wrong password."] } });
    render(<LoginForm linkError={false} />);
    await fillAndSubmit();

    expect(await screen.findByText("Check your email.")).toBeInTheDocument();
    expect(screen.getByText("Wrong password.")).toBeInTheDocument();
    expect(logInAction.mock.calls[0][0]).toMatchObject({ captchaToken: "test-token" });

    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(logInAction).toHaveBeenCalledTimes(2));
    expect(logInAction.mock.calls[1][0]).toMatchObject({ captchaToken: undefined });
  });

  it("shows the link-expired alert only when linkError is true", () => {
    const { rerender } = render(<LoginForm linkError={false} />);
    expect(screen.queryByText(/That link is invalid or has expired/)).not.toBeInTheDocument();
    rerender(<LoginForm linkError />);
    expect(screen.getByText(/That link is invalid or has expired/)).toBeInTheDocument();
  });

  it("shows a pending label while logging in", async () => {
    let finish: (value: unknown) => void = () => {};
    logInAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<LoginForm linkError={false} />);
    await fillAndSubmit();
    expect(await screen.findByRole("button", { name: "Logging in..." })).toBeDisabled();
    finish({ ok: true, data: { redirectTo: "/trainee" } });
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });
});
