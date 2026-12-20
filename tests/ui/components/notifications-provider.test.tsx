// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeNotification } from "../../helpers/fixtures";
import type { AppNotification, UserRole } from "@/lib/types";

let captured: ((notification: AppNotification) => void) | undefined;
vi.mock("@/hooks/use-realtime-notifications", () => ({
  useRealtimeNotifications: (_userId: string, onInsert: (n: AppNotification) => void) => {
    captured = onInsert;
  },
}));
const celebrate = vi.fn();
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => celebrate }));
const toast = vi.fn();
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { NotificationsProvider, useNotifications } = await import("@/components/notifications-provider");

function Probe() {
  const { unread, version } = useNotifications();
  return (
    <div>
      unread:{unread} version:{version}
    </div>
  );
}

function renderProvider(props: { role?: UserRole; initialUnread?: number } = {}) {
  return render(
    <NotificationsProvider userId="user-1" role={props.role ?? "trainee"} initialUnread={props.initialUnread ?? 0}>
      <Probe />
    </NotificationsProvider>,
  );
}

beforeEach(() => {
  captured = undefined;
});

describe("NotificationsProvider", () => {
  it("bumps unread and version, shows a toast and refreshes on a new notification", () => {
    renderProvider({ role: "trainer", initialUnread: 1 });
    expect(screen.getByText("unread:1 version:0")).toBeInTheDocument();

    act(() => captured?.(makeNotification({ type: "measurement_due", title: "Check-in due", body: "Please weigh in" })));

    expect(screen.getByText("unread:2 version:1")).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith("Check-in due", { description: "Please weigh in" });
    expect(router.refresh).toHaveBeenCalled();
    expect(celebrate).not.toHaveBeenCalled();
  });

  it("opens the celebration for a trainee badge_awarded notification, without the prefix", () => {
    renderProvider({ role: "trainee", initialUnread: 0 });

    act(() =>
      captured?.(
        makeNotification({
          type: "badge_awarded",
          title: "Badge unlocked: New PR",
          body: "Nice lift",
          data: { badge_type: "personal_record" },
        }),
      ),
    );

    expect(celebrate).toHaveBeenCalledWith([{ type: "personal_record", title: "New PR", description: "Nice lift" }]);
    expect(toast).not.toHaveBeenCalled();
  });

  it("shows a plain toast for a trainer badge_awarded notification", () => {
    renderProvider({ role: "trainer", initialUnread: 0 });
    act(() =>
      captured?.(makeNotification({ type: "badge_awarded", title: "Badge unlocked: PR", body: null, data: { badge_type: "streak" } })),
    );
    expect(celebrate).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("Badge unlocked: PR", { description: undefined });
  });

  it("falls back to a toast when a trainee badge notification has no badge_type", () => {
    renderProvider({ role: "trainee", initialUnread: 0 });
    act(() => captured?.(makeNotification({ type: "badge_awarded", title: "Badge unlocked: PR", body: "x", data: {} })));
    expect(celebrate).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("Badge unlocked: PR", { description: "x" });
  });

  it("exposes a safe default outside any provider", () => {
    function Bare() {
      const { unread, version, setUnread } = useNotifications();
      return (
        <button type="button" onClick={() => setUnread(3)}>
          bare:{unread}:{version}
        </button>
      );
    }
    render(<Bare />);
    const button = screen.getByRole("button");
    expect(button).toHaveTextContent("bare:0:0");
    // The default setUnread is a no-op; calling it must not throw or change anything.
    button.click();
    expect(button).toHaveTextContent("bare:0:0");
  });

  it("follows initialUnread when the prop changes", () => {
    const { rerender } = renderProvider({ role: "trainee", initialUnread: 0 });
    expect(screen.getByText("unread:0 version:0")).toBeInTheDocument();

    rerender(
      <NotificationsProvider userId="user-1" role="trainee" initialUnread={5}>
        <Probe />
      </NotificationsProvider>,
    );
    expect(screen.getByText("unread:5 version:0")).toBeInTheDocument();
  });
});
