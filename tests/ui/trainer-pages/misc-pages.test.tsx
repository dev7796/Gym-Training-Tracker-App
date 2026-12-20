// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeActor, makeNotification } from "../../helpers/fixtures";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (role?: string) => requirePageRole(role) }));
const countUnread = vi.fn();
const listNotifications = vi.fn();
vi.mock("@/lib/services/notifications", () => ({
  countUnread: (a: unknown) => countUnread(a),
  listNotifications: (a: unknown) => listNotifications(a),
}));
const listRoster = vi.fn();
vi.mock("@/lib/services/roster", () => ({ listRoster: (a: unknown) => listRoster(a) }));

vi.mock("@/components/app-shell", () => ({
  AppShell: (p: { profile: { full_name: string }; unread: number; children: React.ReactNode }) => (
    <div>
      app-shell name:{p.profile.full_name} unread:{p.unread}
      <div>{p.children}</div>
    </div>
  ),
}));
vi.mock("@/components/account-form", () => ({ AccountForm: (p: { email: string | null }) => <div>account-form email:{p.email ?? "none"}</div> }));
vi.mock("@/components/notification-list", () => ({
  NotificationList: (p: { notifications: unknown[]; role: string; pendingLinkIds?: string[] }) => (
    <div>
      notification-list role:{p.role} count:{p.notifications.length} pending:{(p.pendingLinkIds ?? []).join(",")}
    </div>
  ),
}));

const { default: TrainerLayout } = await import("@/app/trainer/layout");
const { default: TrainerAccountPage } = await import("@/app/trainer/account/page");
const { default: TrainerNotificationsPage } = await import("@/app/trainer/notifications/page");
const { default: TrainerRosterLoading } = await import("@/app/trainer/loading");
const { default: TraineeProfileLoading } = await import("@/app/trainer/trainees/[traineeId]/loading");

beforeEach(() => {
  requirePageRole.mockResolvedValue(makeActor({ profile: { full_name: "Alex Coach" } }));
  countUnread.mockResolvedValue(5);
  listNotifications.mockResolvedValue([makeNotification()]);
  listRoster.mockResolvedValue([]);
});

describe("TrainerLayout", () => {
  it("guards as a trainer and renders AppShell with the profile, unread count and children", async () => {
    render(await TrainerLayout({ children: <p>child content</p> }));
    expect(requirePageRole).toHaveBeenCalledWith("trainer");
    expect(screen.getByText(/app-shell name:Alex Coach unread:5/)).toBeInTheDocument();
    expect(screen.getByText("child content")).toBeInTheDocument();
  });
});

describe("TrainerAccountPage", () => {
  it("guards as a trainer and passes the email to the account form", async () => {
    render(await TrainerAccountPage());
    expect(requirePageRole).toHaveBeenCalledWith("trainer");
    expect(screen.getByText(/account-form email:alex_coach@example.test/)).toBeInTheDocument();
    expect(screen.getByText("Account")).toBeInTheDocument();
  });
});

describe("TrainerNotificationsPage", () => {
  it("passes pending link ids and the trainer role to the list", async () => {
    listRoster.mockResolvedValue([
      { link: { id: "pl1", status: "pending" } },
      { link: { id: "al1", status: "active" } },
    ]);
    render(await TrainerNotificationsPage());
    expect(requirePageRole).toHaveBeenCalledWith("trainer");
    expect(screen.getByText(/notification-list role:trainer count:1 pending:pl1/)).toBeInTheDocument();
  });
});

describe("trainer loading skeletons", () => {
  it("renders the roster loading skeleton", () => {
    const { container } = render(<TrainerRosterLoading />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });

  it("renders the trainee-profile loading skeleton", () => {
    const { container } = render(<TraineeProfileLoading />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });
});
