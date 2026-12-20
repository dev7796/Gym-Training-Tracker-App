// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutPlanFull } from "@/lib/types";
import { makeBadge, makeLink, makeMeasurement, makeProfile } from "../../helpers/fixtures";

// Stub each child tab so the workspace test checks composition, not the tabs' internals.
vi.mock("@/components/trainer/overview-tab", () => ({ OverviewTab: (p: { badgeCount: number }) => <div>overview-tab badges:{p.badgeCount}</div> }));
vi.mock("@/components/trainer/measurements-tab", () => ({ MeasurementsTab: (p: { unitSystem: string }) => <div>measurements-tab {p.unitSystem}</div> }));
vi.mock("@/components/trainer/plans-tab", () => ({
  PlansTab: (p: { onNewPlan: () => void }) => (
    <div>
      plans-tab<button type="button" onClick={p.onNewPlan}>tab new plan</button>
    </div>
  ),
}));
vi.mock("@/components/trainer/sessions-tab", () => ({
  SessionsTab: (p: { onStartSession: () => void }) => (
    <div>
      sessions-tab<button type="button" onClick={p.onStartSession}>tab start session</button>
    </div>
  ),
}));
vi.mock("@/components/trainer/start-session-dialog", () => ({
  StartSessionDialog: (p: { open: boolean }) => (p.open ? <div role="dialog">start-session-dialog open</div> : null),
}));
vi.mock("@/components/trainer/new-plan-dialog", () => ({
  NewPlanDialog: (p: { open: boolean }) => (p.open ? <div role="dialog">new-plan-dialog open</div> : null),
}));

const { TraineeWorkspace } = await import("@/components/trainer/trainee-workspace");

function renderWorkspace(overrides: Partial<Parameters<typeof TraineeWorkspace>[0]> = {}) {
  const base: Parameters<typeof TraineeWorkspace>[0] = {
    traineeId: "t1",
    unitSystem: "metric",
    link: makeLink(),
    trainee: makeProfile({ role: "trainee", full_name: "Ana Trainee" }),
    details: null,
    measurements: [],
    badges: [],
    plans: [] as WorkoutPlanFull[],
    sessions: [],
  };
  return render(<TraineeWorkspace {...base} {...overrides} />);
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("TraineeWorkspace due banner", () => {
  it("hides the banner when the last measurement is recent", () => {
    renderWorkspace({ measurements: [makeMeasurement({ measured_at: "2026-12-18T12:00:00.000Z" })] });
    expect(screen.queryByText(/Check-in due/)).not.toBeInTheDocument();
  });

  it("shows the banner 14+ days after the last measurement", () => {
    renderWorkspace({ measurements: [makeMeasurement({ measured_at: "2026-11-01T12:00:00.000Z" })] });
    expect(screen.getByText(/Check-in due/)).toHaveTextContent("since the last measurement");
  });

  it("counts from responded_at when there are no measurements", () => {
    renderWorkspace({ measurements: [], link: makeLink({ responded_at: "2026-11-01T12:00:00.000Z" }) });
    expect(screen.getByText(/Check-in due/)).toHaveTextContent("since the trainee joined");
  });

  it("falls back to requested_at when there is no measurement and no responded_at", () => {
    renderWorkspace({ measurements: [], link: makeLink({ responded_at: null, requested_at: "2026-11-01T12:00:00.000Z" }) });
    expect(screen.getByText(/Check-in due/)).toHaveTextContent("since the trainee joined");
  });
});

describe("TraineeWorkspace tabs and dialogs", () => {
  it("renders every tab's content and passes props through", async () => {
    renderWorkspace({ badges: [makeBadge()] });

    // Overview is the default tab.
    expect(screen.getByText(/overview-tab badges:1/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Measurements" }));
    expect(await screen.findByText(/measurements-tab metric/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Plans" }));
    expect(await screen.findByText(/plans-tab/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Sessions" }));
    expect(await screen.findByText(/sessions-tab/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Badges" }));
    expect(await screen.findByText(makeBadge().title)).toBeInTheDocument();
  });

  it("shows the badges empty state when there are none", async () => {
    renderWorkspace({ badges: [] });
    await userEvent.click(screen.getByRole("tab", { name: "Badges" }));
    expect(await screen.findByText("No badges yet")).toBeInTheDocument();
  });

  it("opens the start-session dialog from the header button", async () => {
    renderWorkspace();
    expect(screen.queryByText("start-session-dialog open")).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: /Start session/ })[0]);
    expect(await screen.findByText("start-session-dialog open")).toBeInTheDocument();
  });

  it("opens the new-plan dialog from the header button", async () => {
    renderWorkspace();
    await userEvent.click(screen.getByRole("button", { name: /New plan/ }));
    expect(await screen.findByText("new-plan-dialog open")).toBeInTheDocument();
  });

  it("opens the same dialogs from the tab buttons", async () => {
    renderWorkspace();
    await userEvent.click(screen.getByRole("tab", { name: "Plans" }));
    await userEvent.click(await screen.findByRole("button", { name: "tab new plan" }));
    expect(await screen.findByText("new-plan-dialog open")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Sessions" }));
    await userEvent.click(await screen.findByRole("button", { name: "tab start session" }));
    expect(await screen.findByText("start-session-dialog open")).toBeInTheDocument();
  });
});
