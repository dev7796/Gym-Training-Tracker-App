// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeActor, makeDetails, makeMeasurement, makeBadge } from "../../helpers/fixtures";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (role?: string) => requirePageRole(role) }));
const countUnread = vi.fn();
const listNotifications = vi.fn();
vi.mock("@/lib/services/notifications", () => ({
  countUnread: (a: unknown) => countUnread(a),
  listNotifications: (a: unknown) => listNotifications(a),
}));
const listMeasurements = vi.fn();
vi.mock("@/lib/services/measurements", () => ({ listMeasurements: (a: unknown, id: string) => listMeasurements(a, id) }));
const getTraineeDetails = vi.fn();
vi.mock("@/lib/services/roster", () => ({ getTraineeDetails: (a: unknown, id: string) => getTraineeDetails(a, id) }));
const listSessions = vi.fn();
vi.mock("@/lib/services/sessions", () => ({ listSessions: (a: unknown, id: string, limit?: number) => listSessions(a, id, limit) }));
const listBadges = vi.fn();
vi.mock("@/lib/services/badges", () => ({ listBadges: (a: unknown, id: string) => listBadges(a, id) }));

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
  NotificationList: (p: { notifications: unknown[]; role: string }) => <div>notification-list role:{p.role} count:{p.notifications.length}</div>,
}));
vi.mock("@/components/measurement-charts", () => ({ MeasurementCharts: (p: { measurements: unknown[]; unitSystem: string }) => <div>charts:{p.measurements.length}:{p.unitSystem}</div> }));
vi.mock("@/components/trainee/baseline-card", () => ({ BaselineCard: () => <div>baseline-card</div> }));
vi.mock("@/components/trainee/measurement-history-table", () => ({ MeasurementHistoryTable: (p: { measurements: unknown[] }) => <div>history-table:{p.measurements.length}</div> }));
vi.mock("@/components/trainee/workout-history", () => ({ WorkoutHistory: (p: { sessions: unknown[] }) => <div>workout-history:{p.sessions.length}</div> }));
vi.mock("@/components/trainee/badges-explorer", () => ({ BadgesExplorer: (p: { badges: unknown[] }) => <div>badges-explorer:{p.badges.length}</div> }));

const { default: TraineeLayout } = await import("@/app/trainee/layout");
const { default: TraineeAccountPage } = await import("@/app/trainee/account/page");
const { default: TraineeNotificationsPage } = await import("@/app/trainee/notifications/page");
const { default: TraineeProgressPage } = await import("@/app/trainee/progress/page");
const { default: TraineeBadgesPage } = await import("@/app/trainee/badges/page");
const { default: TraineeLoading } = await import("@/app/trainee/loading");
const { default: ProgressLoading } = await import("@/app/trainee/progress/loading");
const { default: BadgesLoading } = await import("@/app/trainee/badges/loading");

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  requirePageRole.mockResolvedValue(makeActor({ role: "trainee", profile: { full_name: "Ana Trainee", unit_system: "metric" } }));
  countUnread.mockResolvedValue(2);
  listNotifications.mockResolvedValue([]);
  listMeasurements.mockResolvedValue([]);
  getTraineeDetails.mockResolvedValue(null);
  listSessions.mockResolvedValue([]);
  listBadges.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

describe("TraineeLayout", () => {
  it("guards as a trainee and renders the shell", async () => {
    render(await TraineeLayout({ children: <p>child</p> }));
    expect(requirePageRole).toHaveBeenCalledWith("trainee");
    expect(screen.getByText(/app-shell name:Ana Trainee unread:2/)).toBeInTheDocument();
    expect(screen.getByText("child")).toBeInTheDocument();
  });
});

describe("TraineeAccountPage", () => {
  it("passes the email to the account form", async () => {
    render(await TraineeAccountPage());
    expect(requirePageRole).toHaveBeenCalledWith("trainee");
    expect(screen.getByText(/account-form email:ana@example.test/)).toBeInTheDocument();
  });
});

describe("TraineeNotificationsPage", () => {
  it("renders the list for the trainee role", async () => {
    listNotifications.mockResolvedValue([{}, {}]);
    render(await TraineeNotificationsPage());
    expect(screen.getByText(/notification-list role:trainee count:2/)).toBeInTheDocument();
  });
});

describe("TraineeProgressPage", () => {
  it("computes stats from measurements and shows the baseline when present", async () => {
    getTraineeDetails.mockResolvedValue(makeDetails());
    listMeasurements.mockResolvedValue([
      makeMeasurement({ id: "m1", measured_at: "2026-11-01T12:00:00.000Z", weight_kg: 80, body_fat_pct: 28 }),
      makeMeasurement({ id: "m2", measured_at: "2026-12-06T12:00:00.000Z", weight_kg: 77, body_fat_pct: 25 }),
    ]);
    render(await TraineeProgressPage());

    expect(screen.getByText("Current weight")).toBeInTheDocument();
    expect(screen.getByText("77 kg")).toBeInTheDocument();
    expect(screen.getByText("25%")).toBeInTheDocument();
    // Lost 3 kg since first check-in.
    expect(screen.getByText("−3 kg")).toBeInTheDocument();
    expect(screen.getByText("since your first check-in")).toBeInTheDocument();
    // 14 days since Dec 6 -> "14 days ago".
    expect(screen.getByText("14 days ago")).toBeInTheDocument();
    expect(screen.getByText("baseline-card")).toBeInTheDocument();
    expect(screen.getByText("charts:2:metric")).toBeInTheDocument();
    expect(screen.getByText("history-table:2")).toBeInTheDocument();
    expect(listSessions).toHaveBeenCalledWith(expect.anything(), makeActor({ role: "trainee" }).userId, 20);
  });

  it("shows empty states and no stat tiles when there is no data", async () => {
    render(await TraineeProgressPage());
    expect(screen.queryByText("Current weight")).not.toBeInTheDocument();
    expect(screen.queryByText("baseline-card")).not.toBeInTheDocument();
    expect(screen.getByText("No measurements yet")).toBeInTheDocument();
    expect(screen.getByText("workout-history:0")).toBeInTheDocument();
  });

  it("shows dashes for weight and change when measurements exist but none carry a weight", async () => {
    listMeasurements.mockResolvedValue([
      makeMeasurement({ id: "m1", measured_at: "2026-12-06T12:00:00.000Z", weight_kg: null, body_fat_pct: 20 }),
    ]);
    render(await TraineeProgressPage());
    // Stat tiles render (measurements.length > 0) but weight and change are dashes.
    expect(screen.getByText("Current weight")).toBeInTheDocument();
    expect(screen.getByText("Change in weight")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getAllByText("–").length).toBeGreaterThanOrEqual(2);
    // Last check-in still computed from the measurement date.
    expect(screen.getByText("14 days ago")).toBeInTheDocument();
  });

  it("shows no sign and the default tone when weight is unchanged", async () => {
    listMeasurements.mockResolvedValue([
      makeMeasurement({ id: "m1", measured_at: "2026-11-01T12:00:00.000Z", weight_kg: 75 }),
      makeMeasurement({ id: "m2", measured_at: "2026-12-06T12:00:00.000Z", weight_kg: 75 }),
    ]);
    render(await TraineeProgressPage());
    // Current weight tile shows 75 kg; the change tile shows "0 kg" with no sign.
    expect(screen.getByText("75 kg")).toBeInTheDocument();
    expect(screen.getByText("0 kg")).toBeInTheDocument();
    expect(screen.queryByText("+0 kg")).not.toBeInTheDocument();
    expect(screen.queryByText("−0 kg")).not.toBeInTheDocument();
  });

  it("shows a + change and TrendingUp when weight increased", async () => {
    listMeasurements.mockResolvedValue([
      makeMeasurement({ id: "m1", measured_at: "2026-11-01T12:00:00.000Z", weight_kg: 70 }),
      makeMeasurement({ id: "m2", measured_at: "2026-12-06T12:00:00.000Z", weight_kg: 73, body_fat_pct: null }),
    ]);
    render(await TraineeProgressPage());
    expect(screen.getByText("+3 kg")).toBeInTheDocument();
    // Body fat null -> dash.
    expect(screen.getByText("–")).toBeInTheDocument();
  });
});

describe("TraineeBadgesPage", () => {
  it("shows the earned count in the header and renders the explorer", async () => {
    listBadges.mockResolvedValue([makeBadge({ id: "b1" }), makeBadge({ id: "b2" })]);
    render(await TraineeBadgesPage());
    expect(screen.getByText("2 earned so far")).toBeInTheDocument();
    expect(screen.getByText("badges-explorer:2")).toBeInTheDocument();
  });

  it("shows the first-badge prompt when there are none", async () => {
    listBadges.mockResolvedValue([]);
    render(await TraineeBadgesPage());
    expect(screen.getByText("Earn your first badge")).toBeInTheDocument();
    expect(screen.getByText("badges-explorer:0")).toBeInTheDocument();
  });
});

describe("trainee loading skeletons", () => {
  it("renders each loading skeleton", () => {
    for (const Loading of [TraineeLoading, ProgressLoading, BadgesLoading]) {
      const { container, unmount } = render(<Loading />);
      expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
      unmount();
    }
  });
});
