// @vitest-environment jsdom
/**
 * The real picker disables "Add" for exercises already in the session. SessionTracker still
 * checks, so a stale picker cannot add a second card. A stubbed picker reaches that check.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeDay, makeExercise, makeWorkoutExercise } from "../../helpers/fixtures";
import type { Exercise, WorkoutDayWithExercises } from "@/lib/types";

vi.mock("@/actions/sessions", () => ({
  deleteLogAction: vi.fn(),
  logSetAction: vi.fn(),
  completeSessionAction: vi.fn(),
}));
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(),
  updateExerciseAction: vi.fn(),
  deleteExerciseAction: vi.fn(),
}));
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() });
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/builder/exercise-picker", () => ({
  ExercisePickerSheet: ({ exercises, onPick }: { exercises: Exercise[]; onPick: (exercise: Exercise) => void }) => (
    <div>
      {exercises.map((exercise) => (
        <button key={exercise.id} type="button" onClick={() => onPick(exercise)}>
          pick {exercise.name}
        </button>
      ))}
    </div>
  ),
}));

const { SessionTracker } = await import("@/components/session/session-tracker");

const bench = makeExercise({ id: "bench", name: "Barbell Bench Press", category: "chest" });
const squat = makeExercise({ id: "squat", name: "Back Squat", category: "legs" });
const day: WorkoutDayWithExercises = {
  ...makeDay(),
  exercises: [{ ...makeWorkoutExercise({ id: "we-bench", exercise_id: "bench", position: 0 }), exercise: bench }],
};

function setup() {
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
    />,
  );
}

beforeEach(() => {
  toast.info.mockReset();
});

describe("SessionTracker duplicate guard", () => {
  it("refuses a planned exercise and adds no second card", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "pick Barbell Bench Press" }));

    expect(toast.info).toHaveBeenCalledWith("Barbell Bench Press is already in this session.");
    expect(screen.queryByText("Added this session")).not.toBeInTheDocument();
  });

  it("refuses an exercise that was just added in this session", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "pick Back Squat" }));
    expect(screen.getAllByText("Added this session")).toHaveLength(1);
    expect(toast.info).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "pick Back Squat" }));
    expect(toast.info).toHaveBeenCalledWith("Back Squat is already in this session.");
    expect(screen.getAllByText("Added this session")).toHaveLength(1);
  });
});
