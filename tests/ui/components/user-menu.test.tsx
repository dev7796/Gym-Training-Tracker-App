// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeProfile } from "../../helpers/fixtures";

const logOutAction = vi.fn();
vi.mock("@/actions/auth", () => ({ logOutAction: () => logOutAction() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const { UserMenu } = await import("@/components/user-menu");

describe("UserMenu", () => {
  it("shows the name, @username, role and the role's account link", async () => {
    render(<UserMenu profile={makeProfile({ role: "trainer", full_name: "Alex Coach", username: "alex_coach" })} />);
    await userEvent.click(screen.getByRole("button", { name: "Open account menu" }));

    expect(await screen.findByText("Alex Coach")).toBeInTheDocument();
    expect(screen.getByText(/@alex_coach · trainer/)).toBeInTheDocument();
    expect(screen.getByText("Account").closest("a")).toHaveAttribute("href", "/trainer/account");
  });

  it("points a trainee at the trainee account link", async () => {
    render(<UserMenu profile={makeProfile({ role: "trainee", username: "ana" })} />);
    await userEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    expect((await screen.findByText("Account")).closest("a")).toHaveAttribute("href", "/trainee/account");
  });

  it("logs out from the menu", async () => {
    render(<UserMenu profile={makeProfile()} />);
    await userEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Log out/ }));
    expect(logOutAction).toHaveBeenCalled();
  });
});
