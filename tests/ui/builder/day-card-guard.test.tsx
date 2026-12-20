// @vitest-environment jsdom
/**
 * The real picker disables "Add" for exercises already in the day. DayCard still checks,
 * so a stale picker cannot add a duplicate. A stubbed picker lets the test reach that check.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeDay, makeExercise, makeWorkoutExercise } from "../../helpers/fixtures";
import type { Exercise, WorkoutDayWithExercises } from "@/lib/types";

const addWorkoutExerciseAction = vi.fn();
vi.mock("@/actions/plans", () => ({
  addWorkoutExerciseAction: (input: unknown) => addWorkoutExerciseAction(input),
  deleteDayAction: vi.fn(),
  updateDayAction: vi.fn(),
  updateWorkoutExerciseAction: vi.fn(),
  removeWorkoutExerciseAction: vi.fn(),
}));
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(),
  updateExerciseAction: vi.fn(),
  deleteExerciseAction: vi.fn(),
}));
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

const { DayCard } = await import("@/components/builder/day-card");

const bench = makeExercise({ id: "bench", name: "Bench Press", category: "chest" });
const squat = makeExercise({ id: "squat", name: "Back Squat", category: "legs" });
const day: WorkoutDayWithExercises = {
  ...makeDay(),
  exercises: [{ ...makeWorkoutExercise({ id: "we1", exercise_id: "bench", position: 0 }), exercise: bench }],
};

beforeEach(() => {
  addWorkoutExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeWorkoutExercise() });
  toast.info.mockReset();
});

describe("DayCard duplicate guard", () => {
  it("refuses an exercise that is already in the day", async () => {
    render(<DayCard day={day} exercises={[bench, squat]} />);
    await userEvent.click(screen.getByRole("button", { name: "pick Bench Press" }));

    expect(toast.info).toHaveBeenCalledWith("Bench Press is already in this day.");
    expect(addWorkoutExerciseAction).not.toHaveBeenCalled();
  });

  it("still adds an exercise that is not in the day", async () => {
    render(<DayCard day={day} exercises={[bench, squat]} />);
    await userEvent.click(screen.getByRole("button", { name: "pick Back Squat" }));

    await waitFor(() => expect(addWorkoutExerciseAction).toHaveBeenCalledWith({ dayId: IDS.day, exerciseId: "squat" }));
    expect(toast.info).not.toHaveBeenCalled();
  });
});
