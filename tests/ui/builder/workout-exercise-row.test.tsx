// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeExercise, makeWorkoutExercise } from "../../helpers/fixtures";
import type { WorkoutExerciseWithExercise } from "@/lib/types";

const updateWorkoutExerciseAction = vi.fn();
const removeWorkoutExerciseAction = vi.fn();
vi.mock("@/actions/plans", () => ({
  updateWorkoutExerciseAction: (input: unknown) => updateWorkoutExerciseAction(input),
  removeWorkoutExerciseAction: (input: unknown) => removeWorkoutExerciseAction(input),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { WorkoutExerciseRow } = await import("@/components/builder/workout-exercise-row");

const item: WorkoutExerciseWithExercise = {
  ...makeWorkoutExercise({ target_sets: 4, target_reps: "8-10", rest_seconds: 90, notes: null }),
  exercise: makeExercise({ name: "Bench Press" }),
};

function setup(props: Partial<Parameters<typeof WorkoutExerciseRow>[0]> = {}) {
  const onMoveUp = vi.fn();
  const onMoveDown = vi.fn();
  render(
    <WorkoutExerciseRow
      item={item}
      isFirst={false}
      isLast={false}
      reordering={false}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
      {...props}
    />,
  );
  return { onMoveUp, onMoveDown };
}

beforeEach(() => {
  updateWorkoutExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeWorkoutExercise() });
  removeWorkoutExerciseAction.mockReset().mockResolvedValue({ ok: true, data: undefined });
});

describe("WorkoutExerciseRow", () => {
  it("hides Save until something changes", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("saves numeric sets/rest and text reps, with notes omitted when blank", async () => {
    setup();
    await userEvent.clear(screen.getByLabelText("Sets"));
    await userEvent.type(screen.getByLabelText("Sets"), "5");
    await userEvent.clear(screen.getByLabelText("Rest (sec)"));
    await userEvent.type(screen.getByLabelText("Rest (sec)"), "120");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(updateWorkoutExerciseAction).toHaveBeenCalledWith({
        id: IDS.workoutExercise,
        targetSets: 5,
        targetReps: "8-10",
        restSeconds: 120,
        notes: undefined,
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Exercise updated");
  });

  it("sends the reps as text and the notes string", async () => {
    setup();
    await userEvent.clear(screen.getByLabelText("Reps"));
    await userEvent.type(screen.getByLabelText("Reps"), "12-15");
    await userEvent.type(screen.getByLabelText("Notes"), "slow");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(updateWorkoutExerciseAction).toHaveBeenCalledWith(
        expect.objectContaining({ targetReps: "12-15", notes: "slow", restSeconds: 90 }),
      ),
    );
  });

  it("moves the row up and down through the callbacks", async () => {
    const { onMoveUp, onMoveDown } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Move up" }));
    await userEvent.click(screen.getByRole("button", { name: "Move down" }));
    expect(onMoveUp).toHaveBeenCalledTimes(1);
    expect(onMoveDown).toHaveBeenCalledTimes(1);
  });

  it("disables Move up at the top and Move down at the bottom", () => {
    const first = setup({ isFirst: true });
    expect(screen.getByRole("button", { name: "Move up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move down" })).toBeEnabled();
    void first;
  });

  it("disables both reorder buttons while reordering", () => {
    setup({ isLast: true, reordering: true });
    expect(screen.getByRole("button", { name: "Move up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move down" })).toBeDisabled();
  });

  it("removes after confirming", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: /Remove/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(removeWorkoutExerciseAction).toHaveBeenCalledWith({ id: IDS.workoutExercise }));
  });

  it("shows a server field error on the targets", async () => {
    updateWorkoutExerciseAction.mockResolvedValue({
      ok: false,
      error: "bad",
      fieldErrors: { targetReps: ["Reps are required."] },
    });
    setup();
    await userEvent.clear(screen.getByLabelText("Sets"));
    await userEvent.type(screen.getByLabelText("Sets"), "6");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Reps are required.")).toBeInTheDocument();
  });
});
