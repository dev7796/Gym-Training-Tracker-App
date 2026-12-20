// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeExercise, makeLog } from "../../helpers/fixtures";
import type { ExerciseHistory } from "@/lib/types";
import type { SessionEntry } from "@/components/session/exercise-log-card";

const deleteLogAction = vi.fn();
const logSetAction = vi.fn();
vi.mock("@/actions/sessions", () => ({
  deleteLogAction: (input: unknown) => deleteLogAction(input),
  logSetAction: (input: unknown) => logSetAction(input),
}));
const celebrate = vi.fn();
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => celebrate }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { ExerciseLogCard } = await import("@/components/session/exercise-log-card");

const history: ExerciseHistory = {
  exercise_id: IDS.exercise,
  best_weight_kg: 80,
  last_weight_kg: 70,
  last_reps: 6,
  last_logged_at: "2026-12-01T00:00:00.000Z",
};

const plannedEntry: SessionEntry = {
  exercise: makeExercise(),
  workoutExerciseId: IDS.workoutExercise,
  target: { sets: 4, reps: "8-10", rest: 90 },
};

function setup(props: Partial<Parameters<typeof ExerciseLogCard>[0]> = {}) {
  return render(
    <ExerciseLogCard
      entry={plannedEntry}
      sessionId={IDS.session}
      logs={[]}
      history={history}
      unitSystem="metric"
      completed={false}
      {...props}
    />,
  );
}

beforeEach(() => {
  deleteLogAction.mockReset();
  deleteLogAction.mockResolvedValue({ ok: true, data: undefined });
  logSetAction.mockReset();
  logSetAction.mockResolvedValue({ ok: true, data: { log: {}, newBadges: [] } });
});

describe("ExerciseLogCard", () => {
  it("shows the planned target and the history line in the trainer's units", () => {
    setup();
    expect(screen.getByText("4 sets × 8-10, rest 1m 30s")).toBeInTheDocument();
    expect(screen.getByText(/Last: 70 kg × 6/)).toBeInTheDocument();
    expect(screen.getByText(/Best: 80 kg/)).toBeInTheDocument();
  });

  it("shows history in imperial when the trainer uses lb", () => {
    setup({ unitSystem: "imperial" });
    expect(screen.getByText(/Last: 154.3 lb × 6/)).toBeInTheDocument();
    expect(screen.getByText(/Best: 176.4 lb/)).toBeInTheDocument();
  });

  it("labels an added-this-session exercise and the first-time history", () => {
    setup({ entry: { exercise: makeExercise() }, history: undefined });
    expect(screen.getByText("Added this session")).toBeInTheDocument();
    expect(screen.getByText("First time: no history yet")).toBeInTheDocument();
  });

  it("shows 'no sets' and starts the log row at set 1 when there are no logs", () => {
    setup({ logs: [] });
    expect(screen.getByText("No sets logged yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log set 1" })).toBeInTheDocument();
  });

  it("lists logged sets and deletes one", async () => {
    const logs = [
      makeLog({ id: "l1", set_number: 1, weight_kg: 60, reps: 8, notes: "ok" }),
      makeLog({ id: "l2", set_number: 2, weight_kg: 65, reps: 6, notes: null }),
    ];
    setup({ logs });
    expect(screen.getByText("60 kg")).toBeInTheDocument();
    expect(screen.getByText("ok")).toBeInTheDocument();
    // next set number is logs.length + 1
    expect(screen.getByRole("button", { name: "Log set 3" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Delete set 2" }));
    await waitFor(() => expect(deleteLogAction).toHaveBeenCalledWith({ logId: "l2" }));
  });

  it("prefills the log row with the last set in the session over history", () => {
    const logs = [makeLog({ id: "l1", set_number: 1, weight_kg: 72.5 })];
    setup({ logs });
    expect(screen.getByLabelText("Weight")).toHaveValue(72.5);
  });

  it("falls back to history weight when the session has no logs yet", () => {
    setup({ logs: [] });
    expect(screen.getByLabelText("Weight")).toHaveValue(70);
  });

  it("is read-only when the session is completed", () => {
    const logs = [makeLog({ id: "l1", set_number: 1 })];
    setup({ logs, completed: true });
    expect(screen.queryByRole("button", { name: /Delete set/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Log set/ })).not.toBeInTheDocument();
    // the logged set itself is still visible
    expect(within(screen.getByRole("list")).getByText("60 kg")).toBeInTheDocument();
  });
});
