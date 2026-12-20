// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeExercise } from "../../helpers/fixtures";
import type { MuscleCategory } from "@/lib/types";

const { ExerciseImage } = await import("@/components/exercise-image");

describe("ExerciseImage", () => {
  it("renders an img with no-referrer when the exercise has a picture", () => {
    render(<ExerciseImage exercise={makeExercise({ name: "Bench", category: "chest", image_url: "https://img.test/x.png" })} />);
    const img = screen.getByRole("img", { name: "Bench" });
    expect(img).toHaveAttribute("src", "https://img.test/x.png");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
  });

  it("renders a labelled tile with the category when there is no picture", () => {
    render(<ExerciseImage exercise={makeExercise({ name: "Squat", category: "legs", image_url: null })} />);
    expect(screen.getByRole("img", { name: "Squat (legs)" })).toBeInTheDocument();
  });

  it("falls back to the core style for an unknown category", () => {
    render(
      <ExerciseImage
        exercise={makeExercise({ name: "Mystery", category: "unknown" as MuscleCategory, image_url: null })}
      />,
    );
    // Still renders a labelled tile; the fallback style keeps it from crashing.
    expect(screen.getByRole("img", { name: "Mystery (unknown)" })).toBeInTheDocument();
  });
});
