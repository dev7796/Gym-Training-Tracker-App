// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => <button type="button">theme</button> }));
vi.mock("@/app/(auth)/signup/signup-form", () => ({ SignupForm: () => <div>signup-form</div> }));
vi.mock("@/app/(auth)/login/login-form", () => ({
  LoginForm: ({ next, linkError }: { next?: string; linkError: boolean }) => (
    <div>
      login-form next:{next ?? "none"} linkError:{String(linkError)}
    </div>
  ),
}));
vi.mock("@/app/(auth)/password-forms", () => ({ PasswordForms: ({ mode }: { mode: string }) => <div>password-forms:{mode}</div> }));

const AuthLayout = (await import("@/app/(auth)/layout")).default;
const LoginPage = (await import("@/app/(auth)/login/page")).default;
const SignupPage = (await import("@/app/(auth)/signup/page")).default;
const VerifyEmailPage = (await import("@/app/(auth)/verify-email/page")).default;
const ForgotPasswordPage = (await import("@/app/(auth)/forgot-password/page")).default;
const UpdatePasswordPage = (await import("@/app/(auth)/update-password/page")).default;

describe("AuthLayout", () => {
  it("renders the brand, theme toggle and children", () => {
    render(<AuthLayout>{<p>card body</p>}</AuthLayout>);
    expect(screen.getByText("FitCoach")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "theme" })).toBeInTheDocument();
    expect(screen.getByText("card body")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /FitCoach/ })).toHaveAttribute("href", "/");
  });
});

describe("LoginPage", () => {
  it("passes a same-site next and the link error flag", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ next: "/trainer/x", error: "link" }) }));
    expect(screen.getByText("login-form next:/trainer/x linkError:true")).toBeInTheDocument();
  });

  it("drops a protocol-relative next and clears the link error", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ next: "//evil.example" }) }));
    expect(screen.getByText("login-form next:none linkError:false")).toBeInTheDocument();
  });

  it("drops an absolute-url next", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({ next: "https://evil.example" }) }));
    expect(screen.getByText("login-form next:none linkError:false")).toBeInTheDocument();
  });

  it("handles no search params", async () => {
    render(await LoginPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("login-form next:none linkError:false")).toBeInTheDocument();
  });
});

describe("other auth pages", () => {
  it("signup page renders the signup form", () => {
    render(<SignupPage />);
    expect(screen.getByText("signup-form")).toBeInTheDocument();
  });

  it("verify-email page shows the address when provided", async () => {
    render(await VerifyEmailPage({ searchParams: Promise.resolve({ email: "ana@example.test" }) }));
    expect(screen.getByText("Check your email")).toBeInTheDocument();
    expect(screen.getByText("ana@example.test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to log in" })).toHaveAttribute("href", "/login");
  });

  it("verify-email page omits the address when not provided", async () => {
    render(await VerifyEmailPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Check your email")).toBeInTheDocument();
    expect(screen.queryByText("ana@example.test")).not.toBeInTheDocument();
  });

  it("forgot-password page renders the request form", () => {
    render(<ForgotPasswordPage />);
    expect(screen.getByText("password-forms:request")).toBeInTheDocument();
  });

  it("update-password page renders the update form", () => {
    render(<UpdatePasswordPage />);
    expect(screen.getByText("password-forms:update")).toBeInTheDocument();
  });
});
