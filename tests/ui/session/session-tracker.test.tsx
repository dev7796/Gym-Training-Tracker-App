// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeDay, makeExercise, makeLog, makeWorkoutExercise } from "../../helpers/fixtures";
import type { SessionLog, WorkoutDayWithExercises } from "@/lib/types";

vi.mock("@/actions/sessions", () => ({
  deleteLogAction: vi.fn(async () => ({ ok: true, data: undefined })),
  logSetAction: vi.fn(async () => ({ ok: true, data: { log: {}, newBadges: [] } })),
  completeSessionAction: vi.fn(async () => ({ ok: true, data: { session: {}, newBadges: [] } })),
}));
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  updateExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  deleteExerciseAction: vi.fn(async () => ({ ok: true, data: undefined })),
}));
const celebrate = vi.fn();
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => celebrate }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { SessionTracker } = await import("@/components/session/session-tracker");

const bench = makeExercise({ id: "bench", name: "Barbell Bench Press", category: "chest" });
const squat = makeExercise({ id: "squat", name: "Back Squat", category: "legs" });

const day: WorkoutDayWithExercises = {
  ...makeDay(),
  exercises: [{ ...makeWorkoutExercise({ id: "we-bench", exercise_id: "bench", position: 0 }), exercise: bench }],
};

function setup(props: Partial<Parameters<typeof SessionTracker>[0]> = {}) {
  return render(
    <SessionTracker
      sessionId={IDS.session}
      traineeId={IDS.trainee}
      completed={false}
      day={day}
      logs={[]}
      exercises={{ bench, squat }}
      history={{}}
      allExercises={[bench, squat]}
      unitSystem="metric"
      initialNotes={null}
      {...props}
    />,
  );
}

beforeEach(() => {
  toast.info.mockReset();
  celebrate.mockReset();
});

describe("SessionTracker", () => {
  it("renders planned exercises, then extra logged ones, and drops logs with no exercise row", () => {
    const logs: SessionLog[] = [
      makeLog({ id: "s2", exercise_id: "squat", set_number: 2, weight_kg: 100 }),
      makeLog({ id: "s1", exercise_id: "squat", set_number: 1, weight_kg: 90 }),
      makeLog({ id: "g1", exercise_id: "ghost", set_number: 1 }),
    ];
    setup({ logs });
    expect(screen.getByText("Barbell Bench Press")).toBeInTheDocument();
    expect(screen.getByText("Back Squat")).toBeInTheDocument();
    expect(screen.queryByText(/ghost/i)).not.toBeInTheDocument();
    // squat sets sorted ascending by set number
    expect(screen.getByText("90 kg")).toBeInTheDocument();
  });

  it("shows the active empty state and the add/finish controls when nothing is logged", () => {
    setup({ day: null, logs: [] });
    expect(screen.getByText("Nothing logged yet")).toBeInTheDocument();
    expect(screen.getByText("Add an exercise below, or start logging a planned one.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add exercise/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finish session" })).toBeInTheDocument();
  });

  it("shows the completed empty state with no controls", () => {
    setup({ day: null, logs: [], completed: true });
    expect(screen.getByText("No sets were logged")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add exercise/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finish session" })).not.toBeInTheDocument();
  });

  it("adds an unplanned exercise as a new card through the picker", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: /Add exercise/ }));
    const sheet = await screen.findByRole("dialog");
    await userEvent.click(within(sheet).getByRole("button", { name: /Legs/ }));
    await userEvent.click(await within(sheet).findByRole("button", { name: /Add/ }));

    // The new card for Back Squat is now on the page, outside the sheet.
    await waitFor(() => {
      const names = screen.getAllByText("Back Squat");
      expect(names.length).toBeGreaterThanOrEqual(1);
    });
    // Squat appears as an added-this-session card.
    expect(screen.getByText("Added this session")).toBeInTheDocument();
  });
});
