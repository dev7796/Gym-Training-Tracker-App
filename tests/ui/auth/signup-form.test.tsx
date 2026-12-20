// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PickedTrainer } from "@/components/trainer-picker";

const signUpAction = vi.fn();
vi.mock("@/actions/auth", () => ({ signUpAction: (input: unknown) => signUpAction(input) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
// A tiny trainer picker: a button to pick a trainer, and one to clear it.
vi.mock("@/components/trainer-picker", () => ({
  TrainerPicker: ({ value, onChange }: { value: PickedTrainer | null; onChange: (t: PickedTrainer | null) => void }) => (
    <div>
      <span>picker:{value ? value.id : "none"}</span>
      <button type="button" onClick={() => onChange({ id: "trainer-99", full_name: "Coach", username: "coach" })}>
        pick trainer
      </button>
    </div>
  ),
}));
// Stub Turnstile with buttons for each callback (the real Captcha renders because the env key is set).
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ onSuccess }: { onSuccess: (token: string) => void }) => (
    <button type="button" onClick={() => onSuccess("test-token")}>
      pass captcha
    </button>
  ),
}));

vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
const { SignupForm } = await import("@/app/(auth)/signup/signup-form");

beforeEach(() => {
  signUpAction.mockResolvedValue({ ok: true, data: { needsEmailConfirmation: true, redirectTo: "/verify-email" } });
});

describe("SignupForm", () => {
  it("defaults to trainee and switches role with the toggle", async () => {
    render(<SignupForm />);
    const traineeButton = screen.getByRole("button", { name: /I'm a trainee/ });
    const trainerButton = screen.getByRole("button", { name: /I'm a trainer/ });
    expect(traineeButton).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(trainerButton);
    expect(trainerButton).toHaveAttribute("aria-pressed", "true");
    expect(traineeButton).toHaveAttribute("aria-pressed", "false");
    // The trainer variant hides the trainer picker.
    expect(screen.queryByText(/picker:/)).not.toBeInTheDocument();
  });

  it("lowercases the username and strips invalid characters", async () => {
    render(<SignupForm />);
    const username = screen.getByLabelText("Username");
    await userEvent.type(username, "Ana-Lifts!99");
    expect(username).toHaveValue("analifts99");
  });

  it("sends trainerId for a trainee who picked a trainer and pushes the redirect", async () => {
    render(<SignupForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Ana Trainee");
    await userEvent.type(screen.getByLabelText("Username"), "ana");
    await userEvent.type(screen.getByLabelText("Email"), "ana@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "pick trainer" }));
    await userEvent.click(screen.getByRole("button", { name: "pass captcha" }));
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(signUpAction).toHaveBeenCalledWith({
        role: "trainee",
        fullName: "Ana Trainee",
        username: "ana",
        email: "ana@example.test",
        password: "password123",
        trainerId: "trainer-99",
        captchaToken: "test-token",
      }),
    );
    expect(router.push).toHaveBeenCalledWith("/verify-email");
  });

  it("never sends a trainerId for a trainer, even after one was picked as a trainee", async () => {
    render(<SignupForm />);
    await userEvent.click(screen.getByRole("button", { name: "pick trainer" }));
    await userEvent.click(screen.getByRole("button", { name: /I'm a trainer/ }));
    await userEvent.type(screen.getByLabelText("Full name"), "Alex Coach");
    await userEvent.type(screen.getByLabelText("Username"), "alex");
    await userEvent.type(screen.getByLabelText("Email"), "alex@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(signUpAction).toHaveBeenCalled());
    expect(signUpAction.mock.calls[0][0]).toMatchObject({ role: "trainer", trainerId: undefined });
  });

  it("shows field errors and resets the captcha token after a failed attempt", async () => {
    signUpAction.mockResolvedValue({
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: { username: ["That username is taken."] },
    });
    render(<SignupForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Ana");
    await userEvent.type(screen.getByLabelText("Username"), "ana");
    await userEvent.type(screen.getByLabelText("Email"), "ana@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "pass captcha" }));
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("That username is taken.")).toBeInTheDocument();
    expect(signUpAction.mock.calls[0][0]).toMatchObject({ captchaToken: "test-token" });

    // The token is cleared: a second submit (without re-passing the captcha) carries no token.
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(signUpAction).toHaveBeenCalledTimes(2));
    expect(signUpAction.mock.calls[1][0]).toMatchObject({ captchaToken: undefined });
  });

  it("shows a pending label while submitting", async () => {
    let finish: (value: unknown) => void = () => {};
    signUpAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<SignupForm />);
    await userEvent.type(screen.getByLabelText("Full name"), "Ana");
    await userEvent.type(screen.getByLabelText("Username"), "ana");
    await userEvent.type(screen.getByLabelText("Email"), "ana@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "password123");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("button", { name: "Creating account..." })).toBeDisabled();
    finish({ ok: true, data: { needsEmailConfirmation: true, redirectTo: "/verify-email" } });
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });
});
