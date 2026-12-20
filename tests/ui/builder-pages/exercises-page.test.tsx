// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeActor, makeExercise } from "../../helpers/fixtures";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (...args: unknown[]) => requirePageRole(...args) }));
const listExercises = vi.fn();
vi.mock("@/lib/services/exercises", () => ({ listExercises: (...args: unknown[]) => listExercises(...args) }));
const libraryProps = vi.fn();
vi.mock("@/components/builder/exercise-library", () => ({
  ExerciseLibrary: (props: { exercises: unknown[]; trainerId: string }) => {
    libraryProps(props);
    return <div>library</div>;
  },
}));
vi.mock("@/components/builder/exercise-form-dialog", () => ({
  ExerciseFormDialog: () => <div>form-dialog</div>,
}));

const { default: ExercisesPage } = await import("@/app/trainer/exercises/page");

beforeEach(() => {
  libraryProps.mockReset();
  listExercises.mockReset().mockResolvedValue([makeExercise()]);
});

describe("ExercisesPage", () => {
  it("loads the exercises as a trainer and passes them to the library", async () => {
    const actor = makeActor();
    requirePageRole.mockResolvedValue(actor);

    render(await ExercisesPage());

    expect(requirePageRole).toHaveBeenCalledWith("trainer");
    expect(listExercises).toHaveBeenCalledWith(actor);
    expect(libraryProps).toHaveBeenCalledWith({ exercises: [makeExercise()], trainerId: actor.userId });
    expect(screen.getByRole("heading", { name: "Exercises" })).toBeInTheDocument();
  });
});
