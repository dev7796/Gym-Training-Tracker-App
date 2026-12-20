// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => <button type="button">theme</button> }));

const { default: LandingPage } = await import("@/app/page");

describe("LandingPage", () => {
  it("links to sign up and to log in, and lists the features", () => {
    render(<LandingPage />);

    expect(screen.getByRole("link", { name: "Get started free" })).toHaveAttribute("href", "/signup");
    const loginLinks = screen.getAllByRole("link", { name: /Log in|I already have an account/ });
    expect(loginLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of loginLinks) expect(link).toHaveAttribute("href", "/login");

    expect(screen.getByRole("heading", { name: "AI workout plans" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Private by design" })).toBeInTheDocument();
    expect(screen.getAllByText("FitCoach").length).toBeGreaterThan(0);
  });
});
