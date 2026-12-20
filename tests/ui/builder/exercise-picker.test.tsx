// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../../helpers/fixtures";
import type { Exercise } from "@/lib/types";

const createExerciseAction = vi.fn();
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: (input: unknown) => createExerciseAction(input),
  updateExerciseAction: vi.fn(),
  deleteExerciseAction: vi.fn(),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { ExercisePickerSheet } = await import("@/components/builder/exercise-picker");

const bench = makeExercise({ id: "bench", name: "Barbell Bench Press", category: "chest", equipment: "Barbell", target_muscles: ["Chest", "Triceps"], form_cues: ["Retract shoulders", "Bar to chest"] });
const pushup = makeExercise({ id: "pushup", name: "Push-up", category: "chest", equipment: null, target_muscles: [], form_cues: [] });
const squat = makeExercise({ id: "squat", name: "Back Squat", category: "legs", equipment: "Barbell", form_cues: ["Brace"] });
const lunge = makeExercise({ id: "lunge", name: "Walking Lunge", category: "legs", equipment: "Dumbbell", form_cues: [] });
const plank = makeExercise({ id: "plank", name: "Plank", category: "core", equipment: null, target_muscles: [], form_cues: [] });

const ALL = [bench, pushup, squat, lunge, plank];
const picks = vi.fn();

function Harness({ exercises = ALL, initialAdded = [] as string[], pendingId }: { exercises?: Exercise[]; initialAdded?: string[]; pendingId?: string | null }) {
  const [added, setAdded] = useState<Set<string>>(new Set(initialAdded));
  return (
    <ExercisePickerSheet
      exercises={exercises}
      addedIds={added}
      pendingId={pendingId}
      onPick={(exercise) => {
        picks(exercise);
        setAdded((prev) => new Set(prev).add(exercise.id));
      }}
    />
  );
}

async function openSheet() {
  await userEvent.click(screen.getByRole("button", { name: /Add exercises/ }));
  return screen.findByRole("dialog");
}

function tile(sheet: HTMLElement, label: string): HTMLElement {
  return within(sheet).getByText(label).closest("button") as HTMLElement;
}
function row(sheet: HTMLElement, name: string): HTMLElement {
  return within(sheet).getByText(name).closest("li") as HTMLElement;
}

beforeEach(() => {
  createExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeExercise({ id: "custom", name: "My Move", category: "chest" }) });
  picks.mockReset();
});

describe("ExercisePickerSheet", () => {
  it("shows seven category tiles with counts", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    expect(within(tile(sheet, "Chest")).getByText("2 exercises")).toBeInTheDocument();
    expect(within(tile(sheet, "Legs")).getByText("2 exercises")).toBeInTheDocument();
    expect(within(tile(sheet, "Core")).getByText("1 exercises")).toBeInTheDocument();
    expect(within(tile(sheet, "Cardio")).getByText("0 exercises")).toBeInTheDocument();
  });

  it("lists only the chosen category and goes back to the tiles", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Chest"));
    expect(within(sheet).getByText("Barbell Bench Press")).toBeInTheDocument();
    expect(within(sheet).getByText("Push-up")).toBeInTheDocument();
    expect(within(sheet).queryByText("Back Squat")).not.toBeInTheDocument();

    await userEvent.click(within(sheet).getByRole("button", { name: /Categories/ }));
    expect(within(tile(sheet, "Chest")).getByText("2 exercises")).toBeInTheDocument();
  });

  it("filters by search and by equipment", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Chest"));

    await userEvent.type(within(sheet).getByLabelText("Search exercises"), "bench");
    expect(within(sheet).getByText("Barbell Bench Press")).toBeInTheDocument();
    expect(within(sheet).queryByText("Push-up")).not.toBeInTheDocument();
    await userEvent.clear(within(sheet).getByLabelText("Search exercises"));

    await userEvent.click(within(sheet).getByRole("button", { name: "Barbell" }));
    expect(within(sheet).getByText("Barbell Bench Press")).toBeInTheDocument();
    expect(within(sheet).queryByText("Push-up")).not.toBeInTheDocument();
    await userEvent.click(within(sheet).getByRole("button", { name: "All equipment" }));
    expect(within(sheet).getByText("Push-up")).toBeInTheDocument();
  });

  it("hides the equipment filter when no exercise in the category has equipment", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Core"));
    expect(within(sheet).queryByRole("button", { name: "All equipment" })).not.toBeInTheDocument();
  });

  it("expands and collapses the form cues", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Chest"));

    const cuesToggle = within(sheet).getByRole("button", { name: "Form cues" });
    expect(cuesToggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(cuesToggle);
    expect(within(sheet).getByText("Retract shoulders")).toBeInTheDocument();
    const hide = within(sheet).getByRole("button", { name: "Hide form cues" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(hide);
    expect(within(sheet).queryByText("Retract shoulders")).not.toBeInTheDocument();
  });

  it("omits muscles, equipment and cues for a bare exercise", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Chest"));
    // Push-up has none of these; only one Form cues toggle (for bench) exists.
    expect(within(sheet).getAllByRole("button", { name: "Form cues" })).toHaveLength(1);
    const pushupRow = row(sheet, "Push-up");
    expect(within(pushupRow).queryByRole("button", { name: /Form cues/ })).not.toBeInTheDocument();
  });

  it("adds an exercise, which then shows as Added and cannot be added twice", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Legs"));

    const squatRow = row(sheet, "Back Squat");
    await userEvent.click(within(squatRow).getByRole("button", { name: /Add/ }));
    expect(picks).toHaveBeenCalledWith(squat);

    await waitFor(() => expect(within(squatRow).getByRole("button", { name: /Added/ })).toBeDisabled());
  });

  it("shows ids passed as already added as Added", async () => {
    render(<Harness initialAdded={["squat"]} />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Legs"));
    const squatRow = row(sheet, "Back Squat");
    expect(within(squatRow).getByRole("button", { name: /Added/ })).toBeDisabled();
  });

  it("disables Add for the exercise currently being added", async () => {
    render(<Harness pendingId="squat" />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Legs"));
    const squatRow = row(sheet, "Back Squat");
    expect(within(squatRow).getByRole("button", { name: /Add/ })).toBeDisabled();
  });

  it("shows an empty message when nothing matches the search", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(tile(sheet, "Chest"));
    await userEvent.type(within(sheet).getByLabelText("Search exercises"), "zzzzz");
    expect(within(sheet).getByText(/No exercises match/)).toBeInTheDocument();
  });

  it("opens the custom-exercise form from the tiles and returns the created one", async () => {
    render(<Harness />);
    const sheet = await openSheet();
    await userEvent.click(within(sheet).getByRole("button", { name: /Custom exercise/ }));

    const formDialog = await screen.findByRole("dialog", { name: /New custom exercise/ });
    await userEvent.type(within(formDialog).getByLabelText("Name"), "My Move");
    await userEvent.click(within(formDialog).getByRole("button", { name: "Add exercise" }));

    await waitFor(() =>
      expect(picks).toHaveBeenCalledWith(makeExercise({ id: "custom", name: "My Move", category: "chest" })),
    );
  });

  it("works without addedIds and honours custom trigger props", async () => {
    render(
      <ExercisePickerSheet
        exercises={ALL}
        onPick={picks}
        triggerLabel="Add exercise"
        triggerVariant="secondary"
        triggerSize="lg"
        triggerClassName="w-full"
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: /Add exercise/ }));
    const sheet = await screen.findByRole("dialog");
    await userEvent.click(tile(sheet, "Legs"));
    const squatRow = row(sheet, "Back Squat");
    await userEvent.click(within(squatRow).getByRole("button", { name: /Add/ }));
    expect(picks).toHaveBeenCalledWith(squat);
  });
});
