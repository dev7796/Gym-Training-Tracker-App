// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { makeProfile } from "../../helpers/fixtures";
import type { Profile, UserRole } from "@/lib/types";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/app-nav", () => ({
  DesktopNav: ({ role }: { role: UserRole }) => <nav>desktop:{role}</nav>,
  MobileNav: ({ role }: { role: UserRole }) => <nav>mobile:{role}</nav>,
}));
vi.mock("@/components/badge-celebration", () => ({
  BadgeCelebrationProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/notifications-provider", () => ({
  NotificationsProvider: ({ userId, role, initialUnread, children }: { userId: string; role: UserRole; initialUnread: number; children: React.ReactNode }) => (
    <div>
      <span>
        provider:{userId}:{role}:{initialUnread}
      </span>
      {children}
    </div>
  ),
}));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => <button type="button">theme</button> }));
vi.mock("@/components/user-menu", () => ({ UserMenu: ({ profile }: { profile: Pick<Profile, "full_name"> }) => <span>menu:{profile.full_name}</span> }));

const { AppShell } = await import("@/components/app-shell");

describe("AppShell", () => {
  it("mounts the providers with the profile and wires the chrome around the children", () => {
    render(
      <AppShell profile={makeProfile({ role: "trainer", full_name: "Alex Coach" })} unread={4}>
        <p>page body</p>
      </AppShell>,
    );
    expect(screen.getByText(`provider:${makeProfile({ role: "trainer" }).id}:trainer:4`)).toBeInTheDocument();
    expect(screen.getByText("desktop:trainer")).toBeInTheDocument();
    expect(screen.getByText("mobile:trainer")).toBeInTheDocument();
    expect(screen.getByText("menu:Alex Coach")).toBeInTheDocument();
    expect(screen.getByText("FitCoach")).toBeInTheDocument();
    expect(screen.getByText("page body")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /FitCoach/ })).toHaveAttribute("href", "/trainer");
  });
});
