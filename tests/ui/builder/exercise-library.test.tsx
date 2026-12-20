// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { IDS, makeExercise } from "../../helpers/fixtures";

vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(),
  updateExerciseAction: vi.fn(),
  deleteExerciseAction: vi.fn(),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { ExerciseLibrary } = await import("@/components/builder/exercise-library");

const bench = makeExercise({ id: "bench", name: "Barbell Bench Press", category: "chest", is_global: true, created_by: null });
const curl = makeExercise({ id: "curl", name: "Cable Curl", category: "arms", is_global: false, created_by: IDS.trainer });
const otherCustom = makeExercise({ id: "oc", name: "Secret Lift", category: "chest", is_global: false, created_by: IDS.otherTrainer });

describe("ExerciseLibrary", () => {
  it("shows counts on the chips and every exercise by default", () => {
    render(<ExerciseLibrary exercises={[bench, curl, otherCustom]} trainerId={IDS.trainer} />);
    expect(screen.getByRole("button", { name: "All (3)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chest (2)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Arms (Biceps/Triceps) (1)" })).toBeInTheDocument();
    expect(screen.getByText("Barbell Bench Press")).toBeInTheDocument();
    expect(screen.getByText("Cable Curl")).toBeInTheDocument();
  });

  it("filters by category chip", async () => {
    render(<ExerciseLibrary exercises={[bench, curl, otherCustom]} trainerId={IDS.trainer} />);
    await userEvent.click(screen.getByRole("button", { name: "Arms (Biceps/Triceps) (1)" }));
    expect(screen.getByText("Cable Curl")).toBeInTheDocument();
    expect(screen.queryByText("Barbell Bench Press")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "All (3)" }));
    expect(screen.getByText("Barbell Bench Press")).toBeInTheDocument();
  });

  it("filters by search", async () => {
    render(<ExerciseLibrary exercises={[bench, curl, otherCustom]} trainerId={IDS.trainer} />);
    await userEvent.type(screen.getByLabelText("Search exercises"), "cable");
    expect(screen.getByText("Cable Curl")).toBeInTheDocument();
    expect(screen.queryByText("Barbell Bench Press")).not.toBeInTheDocument();
  });

  it("limits to the trainer's own custom exercises with the toggle", async () => {
    render(<ExerciseLibrary exercises={[bench, curl, otherCustom]} trainerId={IDS.trainer} />);
    await userEvent.click(screen.getByRole("button", { name: "My exercises" }));
    expect(screen.getByText("Cable Curl")).toBeInTheDocument();
    // only the trainer's own custom one shows a Custom badge; the other trainer's is hidden
    expect(screen.queryByText("Secret Lift")).not.toBeInTheDocument();
    expect(screen.queryByText("Barbell Bench Press")).not.toBeInTheDocument();
    expect(screen.getByText("Custom")).toBeInTheDocument();
  });

  it("shows the generic empty state when nothing matches", async () => {
    render(<ExerciseLibrary exercises={[bench, curl]} trainerId={IDS.trainer} />);
    await userEvent.type(screen.getByLabelText("Search exercises"), "zzzzz");
    expect(screen.getByText("No exercises found")).toBeInTheDocument();
    expect(screen.getByText("Try a different search or category.")).toBeInTheDocument();
  });

  it("shows the my-exercises empty state when the trainer has no custom ones", async () => {
    render(<ExerciseLibrary exercises={[bench]} trainerId={IDS.trainer} />);
    await userEvent.click(screen.getByRole("button", { name: "My exercises" }));
    expect(screen.getByText("No exercises found")).toBeInTheDocument();
    expect(screen.getByText("You have not added any custom exercises yet.")).toBeInTheDocument();
  });
});
