// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeDay, makeExercise, makeWorkoutExercise } from "../../helpers/fixtures";
import type { WorkoutDayWithExercises } from "@/lib/types";

const addWorkoutExerciseAction = vi.fn();
const deleteDayAction = vi.fn();
const updateDayAction = vi.fn();
const updateWorkoutExerciseAction = vi.fn();
const removeWorkoutExerciseAction = vi.fn();
vi.mock("@/actions/plans", () => ({
  addWorkoutExerciseAction: (input: unknown) => addWorkoutExerciseAction(input),
  deleteDayAction: (input: unknown) => deleteDayAction(input),
  updateDayAction: (input: unknown) => updateDayAction(input),
  updateWorkoutExerciseAction: (input: unknown) => updateWorkoutExerciseAction(input),
  removeWorkoutExerciseAction: (input: unknown) => removeWorkoutExerciseAction(input),
}));
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  updateExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  deleteExerciseAction: vi.fn(async () => ({ ok: true, data: undefined })),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { DayCard } = await import("@/components/builder/day-card");

const bench = makeExercise({ id: "bench", name: "Bench Press", category: "chest" });
const squat = makeExercise({ id: "squat", name: "Back Squat", category: "legs" });
const press = makeExercise({ id: "press", name: "Overhead Press", category: "shoulders" });

const emptyDay: WorkoutDayWithExercises = { ...makeDay({ weekday: 1, focus: "Push" }), exercises: [] };
const twoExerciseDay: WorkoutDayWithExercises = {
  ...makeDay({ weekday: 1, focus: "Push" }),
  exercises: [
    { ...makeWorkoutExercise({ id: "we1", exercise_id: "bench", position: 0 }), exercise: bench },
    { ...makeWorkoutExercise({ id: "we2", exercise_id: "squat", position: 1 }), exercise: squat },
  ],
};

beforeEach(() => {
  addWorkoutExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeWorkoutExercise() });
  deleteDayAction.mockReset().mockResolvedValue({ ok: true, data: undefined });
  updateDayAction.mockReset().mockResolvedValue({ ok: true, data: makeDay() });
  updateWorkoutExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeWorkoutExercise() });
  removeWorkoutExerciseAction.mockReset().mockResolvedValue({ ok: true, data: undefined });
  toast.info.mockReset();
});

describe("DayCard", () => {
  it("shows an empty state when the day has no exercises", () => {
    render(<DayCard day={emptyDay} exercises={[bench, squat]} />);
    expect(screen.getByText("No exercises yet")).toBeInTheDocument();
  });

  it("starts clean for a day with no weekday and no focus", () => {
    const bareDay: WorkoutDayWithExercises = { ...makeDay({ weekday: null, focus: null }), exercises: [] };
    render(<DayCard day={bareDay} exercises={[bench]} />);
    expect(screen.getByText("No weekday")).toBeInTheDocument();
    expect(screen.getByLabelText("Focus")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Save day" })).not.toBeInTheDocument();
  });

  it("saves day edits with weekday and focus", async () => {
    render(<DayCard day={emptyDay} exercises={[bench]} />);
    expect(screen.queryByRole("button", { name: "Save day" })).not.toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("Title"));
    await userEvent.type(screen.getByLabelText("Title"), "Upper");
    await userEvent.click(screen.getByRole("button", { name: "Save day" }));

    await waitFor(() =>
      expect(updateDayAction).toHaveBeenCalledWith({
        dayId: IDS.day,
        title: "Upper",
        weekday: 1,
        focus: "Push",
      }),
    );
  });

  it("clears the weekday and focus when they are emptied", async () => {
    render(<DayCard day={emptyDay} exercises={[bench]} />);
    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "No weekday" }));
    await userEvent.clear(screen.getByLabelText("Focus"));
    await userEvent.click(screen.getByRole("button", { name: "Save day" }));

    await waitFor(() =>
      expect(updateDayAction).toHaveBeenCalledWith({
        dayId: IDS.day,
        title: "Day 1 / Monday",
        weekday: undefined,
        focus: undefined,
      }),
    );
  });

  it("deletes the day after confirming", async () => {
    render(<DayCard day={emptyDay} exercises={[bench]} />);
    await userEvent.click(screen.getByRole("button", { name: /Delete day/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete day" }));
    await waitFor(() => expect(deleteDayAction).toHaveBeenCalledWith({ dayId: IDS.day }));
  });

  it("swaps two exercises with two position writes", async () => {
    render(<DayCard day={twoExerciseDay} exercises={[bench, squat]} />);
    const moveDowns = screen.getAllByRole("button", { name: "Move down" });
    await userEvent.click(moveDowns[0]); // move the first exercise down

    await waitFor(() => expect(updateWorkoutExerciseAction).toHaveBeenCalledTimes(2));
    expect(updateWorkoutExerciseAction.mock.calls[0][0]).toMatchObject({ id: "we1", position: 1 });
    expect(updateWorkoutExerciseAction.mock.calls[1][0]).toMatchObject({ id: "we2", position: 0 });
  });

  it("moves the second exercise up with two position writes", async () => {
    render(<DayCard day={twoExerciseDay} exercises={[bench, squat]} />);
    const moveUps = screen.getAllByRole("button", { name: "Move up" });
    await userEvent.click(moveUps[1]); // move the second exercise up

    await waitFor(() => expect(updateWorkoutExerciseAction).toHaveBeenCalledTimes(2));
    expect(updateWorkoutExerciseAction.mock.calls[0][0]).toMatchObject({ id: "we2", position: 0 });
    expect(updateWorkoutExerciseAction.mock.calls[1][0]).toMatchObject({ id: "we1", position: 1 });
  });

  it("stops after the first write if it fails", async () => {
    updateWorkoutExerciseAction.mockResolvedValueOnce({ ok: false, error: "nope" });
    render(<DayCard day={twoExerciseDay} exercises={[bench, squat]} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Move down" })[0]);

    await waitFor(() => expect(updateWorkoutExerciseAction).toHaveBeenCalledTimes(1));
  });

  it("adds an exercise to the day through the picker", async () => {
    render(<DayCard day={emptyDay} exercises={[bench, squat, press]} />);
    await userEvent.click(screen.getByRole("button", { name: /Add exercises/ }));
    const sheet = await screen.findByRole("dialog");
    await userEvent.click(within(sheet).getByRole("button", { name: /Shoulders/ }));
    await userEvent.click(await within(sheet).findByRole("button", { name: /Add/ }));

    await waitFor(() => expect(addWorkoutExerciseAction).toHaveBeenCalledWith({ dayId: IDS.day, exerciseId: "press" }));
  });
});
