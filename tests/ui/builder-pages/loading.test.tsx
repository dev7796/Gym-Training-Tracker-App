// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const { default: ExercisesLoading } = await import("@/app/trainer/exercises/loading");
const { default: SessionLoading } = await import("@/app/trainer/sessions/[sessionId]/loading");
const { default: PlanLoading } = await import("@/app/trainer/trainees/[traineeId]/plans/[planId]/loading");
const { default: AiLoading } = await import("@/app/trainer/trainees/[traineeId]/plans/ai/loading");

describe("loading placeholders", () => {
  it("renders the exercises loading skeletons", () => {
    const { container } = render(<ExercisesLoading />);
    expect(container.querySelectorAll("div").length).toBeGreaterThan(0);
  });

  it("renders the session loading skeletons", () => {
    const { container } = render(<SessionLoading />);
    expect(container.firstChild).not.toBeNull();
  });

  it("renders the plan-builder loading skeletons", () => {
    const { container } = render(<PlanLoading />);
    expect(container.firstChild).not.toBeNull();
  });

  it("renders the AI generator loading skeletons", () => {
    const { container } = render(<AiLoading />);
    expect(container.firstChild).not.toBeNull();
  });
});
