// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeNotification } from "../../helpers/fixtures";
import type { NotificationType } from "@/lib/types";

const markNotificationsReadAction = vi.fn();
const deleteNotificationAction = vi.fn();
vi.mock("@/actions/account", () => ({
  markNotificationsReadAction: (input: unknown) => markNotificationsReadAction(input),
  deleteNotificationAction: (input: unknown) => deleteNotificationAction(input),
}));
const respondToLinkAction = vi.fn();
vi.mock("@/actions/roster", () => ({ respondToLinkAction: (input: unknown) => respondToLinkAction(input) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const setUnread = vi.fn();
vi.mock("@/components/notifications-provider", () => ({ useNotifications: () => ({ unread: 0, version: 0, setUnread }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, onClick }: { href: string; children: React.ReactNode; onClick?: () => void }) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
}));

const { NotificationList } = await import("@/components/notification-list");

beforeEach(() => {
  markNotificationsReadAction.mockResolvedValue({ ok: true, data: undefined });
  deleteNotificationAction.mockResolvedValue({ ok: true, data: undefined });
  respondToLinkAction.mockResolvedValue({ ok: true, data: { id: IDS.link } });
});

describe("NotificationList", () => {
  it("shows a trainer-specific empty state", () => {
    render(<NotificationList notifications={[]} role="trainer" />);
    expect(screen.getByText("No notifications yet")).toBeInTheDocument();
    expect(screen.getByText(/New trainee requests, badges and measurement reminders/)).toBeInTheDocument();
  });

  it("shows a trainee-specific empty state", () => {
    render(<NotificationList notifications={[]} role="trainee" />);
    expect(screen.getByText(/Shared plans, badges and reminders/)).toBeInTheDocument();
  });

  it("counts the unread notifications and shows All caught up when none are unread", () => {
    const { rerender } = render(
      <NotificationList
        notifications={[makeNotification({ id: "n1", read_at: null }), makeNotification({ id: "n2", read_at: "2026-12-20T10:00:00Z" })]}
        role="trainer"
        pendingLinkIds={[]}
      />,
    );
    expect(screen.getByText("1 unread")).toBeInTheDocument();

    rerender(
      <NotificationList
        notifications={[makeNotification({ id: "n2", type: "link_approved", read_at: "2026-12-20T10:00:00Z" })]}
        role="trainee"
      />,
    );
    expect(screen.getByText("All caught up")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mark all read/ })).toBeDisabled();
  });

  it("marks all read and zeroes the provider unread only on success", async () => {
    render(
      <NotificationList notifications={[makeNotification({ id: "n1", read_at: null })]} role="trainer" pendingLinkIds={[]} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Mark all read/ }));
    await waitFor(() => expect(markNotificationsReadAction).toHaveBeenCalledWith({}));
    expect(setUnread).toHaveBeenCalledWith(0);
  });

  it("does not zero the provider unread when mark all read fails", async () => {
    markNotificationsReadAction.mockResolvedValue({ ok: false, error: "nope" });
    render(
      <NotificationList notifications={[makeNotification({ id: "n1", read_at: null })]} role="trainer" pendingLinkIds={[]} />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Mark all read/ }));
    await waitFor(() => expect(markNotificationsReadAction).toHaveBeenCalled());
    expect(setUnread).not.toHaveBeenCalled();
  });

  it("lets a trainer approve a pending trainee request, then marks it read", async () => {
    const note = makeNotification({ id: "n1", type: "trainee_signup", read_at: null, data: { link_id: IDS.link, trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[IDS.link]} />);

    await userEvent.click(screen.getByRole("button", { name: /Approve \/ Onboard/ }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalledWith({ linkId: IDS.link, decision: "active" }));
    await waitFor(() => expect(markNotificationsReadAction).toHaveBeenCalledWith({ notificationId: "n1" }));
  });

  it("does not mark read when the approve response fails", async () => {
    respondToLinkAction.mockResolvedValue({ ok: false, error: "cannot" });
    const note = makeNotification({ id: "n1", type: "trainee_signup", read_at: null, data: { link_id: IDS.link, trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[IDS.link]} />);

    await userEvent.click(screen.getByRole("button", { name: /Approve \/ Onboard/ }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalled());
    expect(markNotificationsReadAction).not.toHaveBeenCalled();
  });

  it("lets a trainer decline a pending trainee request, then marks it read", async () => {
    const note = makeNotification({ id: "n1", type: "trainee_signup", read_at: null, data: { link_id: IDS.link, trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[IDS.link]} />);

    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalledWith({ linkId: IDS.link, decision: "declined" }));
    await waitFor(() => expect(markNotificationsReadAction).toHaveBeenCalledWith({ notificationId: "n1" }));
  });

  it("does not mark read when the decline response fails", async () => {
    respondToLinkAction.mockResolvedValue({ ok: false, error: "cannot" });
    const note = makeNotification({ id: "n1", type: "trainee_signup", read_at: null, data: { link_id: IDS.link, trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[IDS.link]} />);

    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalled());
    expect(markNotificationsReadAction).not.toHaveBeenCalled();
  });

  it("hides the answer buttons when the link is not pending", () => {
    const note = makeNotification({ id: "n1", type: "trainee_signup", data: { link_id: IDS.link, trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[]} />);
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Decline" })).not.toBeInTheDocument();
  });

  it("hides the answer buttons when a signup notification carries no link id", () => {
    const note = makeNotification({ id: "n1", type: "trainee_signup", data: { trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[IDS.link]} />);
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });

  it("never shows answer buttons to a trainee", () => {
    const note = makeNotification({ id: "n1", type: "trainee_signup", user_id: IDS.trainee, data: { link_id: IDS.link } });
    render(<NotificationList notifications={[note]} role="trainee" pendingLinkIds={[IDS.link]} />);
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });

  it("marks an unread linked notification read when it is clicked, but not an already-read one", async () => {
    const unread = makeNotification({ id: "n1", type: "measurement_due", read_at: null, data: { trainee_id: IDS.trainee } });
    const already = makeNotification({ id: "n2", type: "plan_published", read_at: "2026-12-20T10:00:00Z", data: { trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[unread, already]} role="trainer" pendingLinkIds={[]} />);

    const links = screen.getAllByRole("link");
    await userEvent.click(links[0]);
    await waitFor(() => expect(markNotificationsReadAction).toHaveBeenCalledWith({ notificationId: "n1" }));

    markNotificationsReadAction.mockClear();
    await userEvent.click(links[1]);
    expect(markNotificationsReadAction).not.toHaveBeenCalled();
  });

  it("dismisses a notification", async () => {
    render(<NotificationList notifications={[makeNotification({ id: "n1" })]} role="trainer" pendingLinkIds={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    await waitFor(() => expect(deleteNotificationAction).toHaveBeenCalledWith({ notificationId: "n1" }));
  });

  it("routes each notification type to the right page for a trainer", () => {
    const withTrainee = makeNotification({ id: "n1", type: "link_approved", data: { trainee_id: IDS.trainee } });
    const withoutTrainee = makeNotification({ id: "n2", type: "plan_published", data: {} });
    render(<NotificationList notifications={[withTrainee, withoutTrainee]} role="trainer" pendingLinkIds={[]} />);
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", `/trainer/trainees/${IDS.trainee}`);
    expect(links[1]).toHaveAttribute("href", "/trainer");
  });

  it("routes each notification type to the right page for a trainee", () => {
    const types: { type: NotificationType; href: string | null }[] = [
      { type: "plan_published", href: "/trainee" },
      { type: "link_approved", href: "/trainee" },
      { type: "link_declined", href: "/trainee" },
      { type: "badge_awarded", href: "/trainee/badges" },
      { type: "measurement_due", href: "/trainee/progress" },
      { type: "trainee_signup", href: null },
    ];
    render(
      <NotificationList
        notifications={types.map((entry, index) => makeNotification({ id: `n${index}`, type: entry.type, user_id: IDS.trainee, data: {} }))}
        role="trainee"
      />,
    );
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(["/trainee", "/trainee", "/trainee", "/trainee/badges", "/trainee/progress"]);
  });

  it("falls back to the bell icon and the body paragraph for an unknown type", () => {
    const note = makeNotification({ id: "n1", type: "weird" as NotificationType, body: null, data: { trainee_id: IDS.trainee } });
    render(<NotificationList notifications={[note]} role="trainer" pendingLinkIds={[]} />);
    expect(screen.getByText("New trainee request")).toBeInTheDocument();
  });
});
