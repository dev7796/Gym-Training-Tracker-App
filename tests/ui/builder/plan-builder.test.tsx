// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeDay, makeExercise, makePlan } from "../../helpers/fixtures";
import type { WorkoutDayWithExercises, WorkoutPlanFull } from "@/lib/types";

vi.mock("@/actions/plans", () => ({
  updatePlanAction: vi.fn(async () => ({ ok: true, data: makePlan() })),
  publishPlanAction: vi.fn(async () => ({ ok: true, data: makePlan() })),
  unpublishPlanAction: vi.fn(async () => ({ ok: true, data: makePlan() })),
  addDayAction: vi.fn(async () => ({ ok: true, data: makeDay() })),
  updateDayAction: vi.fn(async () => ({ ok: true, data: makeDay() })),
  deleteDayAction: vi.fn(async () => ({ ok: true, data: undefined })),
  addWorkoutExerciseAction: vi.fn(async () => ({ ok: true, data: {} })),
  updateWorkoutExerciseAction: vi.fn(async () => ({ ok: true, data: {} })),
  removeWorkoutExerciseAction: vi.fn(async () => ({ ok: true, data: undefined })),
}));
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  updateExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  deleteExerciseAction: vi.fn(async () => ({ ok: true, data: undefined })),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { PlanBuilder } = await import("@/components/builder/plan-builder");

function planWithDayNumbers(numbers: number[]): WorkoutPlanFull {
  const days: WorkoutDayWithExercises[] = numbers.map((n) => ({
    ...makeDay({ id: `day-${n}`, day_number: n, title: `Day ${n}` }),
    exercises: [],
  }));
  return { ...makePlan(), days };
}

describe("PlanBuilder", () => {
  it("shows the empty state and proposes day 1 for a plan with no days", async () => {
    render(<PlanBuilder plan={planWithDayNumbers([])} traineeName="Ana" exercises={[]} />);
    expect(
      screen.getByText("No days yet. Add the first training day to start building the plan."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("This will be day 1.")).toBeInTheDocument();
  });

  it("renders a card per day and proposes the smallest free day number", async () => {
    render(<PlanBuilder plan={planWithDayNumbers([1, 3])} traineeName="Ana" exercises={[]} />);
    // Two day cards are rendered; the empty-state text is gone.
    expect(screen.queryByText(/No days yet/)).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Day 1")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Day 3")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("This will be day 2.")).toBeInTheDocument();
  });

  it("disables Add day once all 14 days are used", () => {
    const numbers = Array.from({ length: 14 }, (_, i) => i + 1);
    render(<PlanBuilder plan={planWithDayNumbers(numbers)} traineeName="Ana" exercises={[]} />);
    expect(screen.getByRole("button", { name: /Add day/ })).toBeDisabled();
  });
});
