// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../../helpers/fixtures";

vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(),
  updateExerciseAction: vi.fn(async () => ({ ok: true, data: makeExercise() })),
  deleteExerciseAction: vi.fn(),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { ExerciseCard } = await import("@/components/builder/exercise-card");

beforeEach(() => {});

describe("ExerciseCard", () => {
  it("opens details for a custom exercise and offers editing", async () => {
    const exercise = makeExercise({ name: "Incline Curl", is_global: false, equipment: "Dumbbell", target_muscles: ["Biceps"], form_cues: ["Elbows tucked"] });
    render(<ExerciseCard exercise={exercise} isCustom />);
    expect(screen.getByText("Custom")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Incline Curl/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Biceps")).toBeInTheDocument();
    expect(within(dialog).getByText("Elbows tucked")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Edit exercise/ })).toBeInTheDocument();
  });

  it("shows a built-in note and no edit for a global exercise", async () => {
    const exercise = makeExercise({ name: "Barbell Bench Press", is_global: true, equipment: null, target_muscles: [], form_cues: [] });
    render(<ExerciseCard exercise={exercise} isCustom={false} />);
    expect(screen.queryByText("Custom")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Barbell Bench Press/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Equipment:/).parentElement).toHaveTextContent("Equipment: None");
    expect(within(dialog).getByText("No form cues recorded.")).toBeInTheDocument();
    expect(within(dialog).getByText(/built-in exercise and cannot be edited/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Edit exercise/ })).not.toBeInTheDocument();
  });

  it("closes the details after saving an edit", async () => {
    const exercise = makeExercise({ name: "Incline Curl", is_global: false });
    render(<ExerciseCard exercise={exercise} isCustom />);
    await userEvent.click(screen.getByRole("button", { name: /Incline Curl/ }));
    await userEvent.click(screen.getByRole("button", { name: /Edit exercise/ }));

    const editDialog = await screen.findByRole("dialog", { name: /Edit exercise/ });
    await userEvent.type(within(editDialog).getByLabelText("Name"), "!");
    await userEvent.click(within(editDialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
