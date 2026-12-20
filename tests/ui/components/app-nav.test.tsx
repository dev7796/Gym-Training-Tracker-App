// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let pathname = "/trainer";
let unread = 0;
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/components/notifications-provider", () => ({ useNotifications: () => ({ unread, version: 0, setUnread: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { DesktopNav, MobileNav } = await import("@/components/app-nav");

function linkByName(name: string) {
  return screen.getByRole("link", { name });
}

describe("app navigation menus", () => {
  it("gives the trainer its own menu", () => {
    pathname = "/trainer";
    unread = 0;
    render(<DesktopNav role="trainer" />);
    for (const label of ["Roster", "Exercises", "Alerts", "Account"]) {
      expect(linkByName(label)).toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: "My plan" })).not.toBeInTheDocument();
  });

  it("gives the trainee its own menu", () => {
    pathname = "/trainee";
    unread = 0;
    render(<DesktopNav role="trainee" />);
    for (const label of ["My plan", "Progress", "Badges", "Alerts", "Account"]) {
      expect(linkByName(label)).toBeInTheDocument();
    }
    expect(screen.queryByRole("link", { name: "Roster" })).not.toBeInTheDocument();
  });

  it("marks the home as active only on the home path and its trainees/sessions sub-paths", () => {
    unread = 0;
    pathname = "/trainer";
    const { rerender } = render(<DesktopNav role="trainer" />);
    expect(linkByName("Roster")).toHaveAttribute("aria-current", "page");
    expect(linkByName("Exercises")).not.toHaveAttribute("aria-current");

    pathname = "/trainer/trainees/123";
    rerender(<DesktopNav role="trainer" />);
    expect(linkByName("Roster")).toHaveAttribute("aria-current", "page");

    pathname = "/trainer/sessions/abc";
    rerender(<DesktopNav role="trainer" />);
    expect(linkByName("Roster")).toHaveAttribute("aria-current", "page");

    // A non-home item is active on its exact path and its sub-paths.
    pathname = "/trainer/exercises";
    rerender(<DesktopNav role="trainer" />);
    expect(linkByName("Exercises")).toHaveAttribute("aria-current", "page");
    expect(linkByName("Roster")).not.toHaveAttribute("aria-current");

    pathname = "/trainer/exercises/55";
    rerender(<DesktopNav role="trainer" />);
    expect(linkByName("Exercises")).toHaveAttribute("aria-current", "page");
  });

  it("shows the unread dot with the count, 9+ above nine, and nothing at zero", () => {
    pathname = "/trainer";
    unread = 3;
    const { rerender } = render(<DesktopNav role="trainer" />);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("unread")).toBeInTheDocument();

    unread = 15;
    rerender(<DesktopNav role="trainer" />);
    expect(screen.getByText("9+")).toBeInTheDocument();

    unread = 0;
    rerender(<DesktopNav role="trainer" />);
    expect(screen.queryByText("9+")).not.toBeInTheDocument();
    expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
  });

  it("renders the mobile menu with the active item and the unread dot", () => {
    pathname = "/trainee/progress";
    unread = 2;
    render(<MobileNav role="trainee" />);
    expect(linkByName("Progress")).toHaveAttribute("aria-current", "page");
    expect(linkByName("My plan")).not.toHaveAttribute("aria-current");
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});
