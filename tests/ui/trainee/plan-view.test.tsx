// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { PlanView } from "@/components/trainee/plan-view";
import { PlanCard } from "@/components/trainee/plan-card";
import type { ExerciseHistory, WorkoutPlanFull } from "@/lib/types";
import { makeDay, makeExercise, makePlan, makeWorkoutExercise } from "../../helpers/fixtures";

function planWithTwoDays(): WorkoutPlanFull {
  const push = makeWorkoutExercise({
    id: "we-1",
    exercise_id: "ex-bench",
    target_sets: 4,
    target_reps: "8-10",
    rest_seconds: 90,
    notes: "Controlled tempo",
  });
  const legs = makeWorkoutExercise({ id: "we-2", exercise_id: "ex-squat", target_sets: 5, target_reps: "5", rest_seconds: 120, notes: null });
  return {
    ...makePlan({ status: "published", published_at: "2026-12-01T12:00:00.000Z" }),
    days: [
      {
        ...makeDay({ id: "day-1", day_number: 1, weekday: 1, focus: "Upper body" }),
        exercises: [{ ...push, exercise: makeExercise({ id: "ex-bench", name: "Bench Press", form_cues: ["Retract scapula", "Bar to chest"] }) }],
      },
      {
        ...makeDay({ id: "day-2", day_number: 2, weekday: null, title: "Leg day", focus: null }),
        exercises: [{ ...legs, exercise: makeExercise({ id: "ex-squat", name: "Back Squat", form_cues: [] }) }],
      },
    ],
  };
}

describe("PlanView", () => {
  it("shows the first day by default and switches days via the selector", async () => {
    render(<PlanView plan={planWithTwoDays()} history={{}} unitSystem="metric" />);

    // Day 1 content.
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
    expect(screen.getByText("4 sets × 8-10 · Rest 1m 30s")).toBeInTheDocument();
    expect(screen.getByText("Controlled tempo")).toBeInTheDocument();
    expect(screen.getByText("Upper body")).toBeInTheDocument();
    // Weekday label from weekday number.
    expect(screen.getByText("Monday")).toBeInTheDocument();
    expect(screen.queryByText("Back Squat")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Day 2/ }));
    expect(screen.getByText("Back Squat")).toBeInTheDocument();
    expect(screen.getByText("5 sets × 5 · Rest 2m")).toBeInTheDocument();
    // Day 2 has no weekday, so its title is shown instead.
    expect(screen.getByText("Leg day")).toBeInTheDocument();
    expect(screen.queryByText("Bench Press")).not.toBeInTheDocument();
  });

  it("toggles form cues open and closed", async () => {
    render(<PlanView plan={planWithTwoDays()} history={{}} unitSystem="metric" />);
    const cuesBtn = screen.getByRole("button", { name: /Form cues/ });
    expect(cuesBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Retract scapula")).not.toBeInTheDocument();

    await userEvent.click(cuesBtn);
    expect(cuesBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Retract scapula")).toBeInTheDocument();
    expect(screen.getByText("Bar to chest")).toBeInTheDocument();

    await userEvent.click(cuesBtn);
    expect(screen.queryByText("Retract scapula")).not.toBeInTheDocument();
  });

  it("shows last and best history only when history exists for the exercise", () => {
    const history: Record<string, ExerciseHistory> = {
      "ex-bench": { exercise_id: "ex-bench", best_weight_kg: 90, last_weight_kg: 80, last_reps: 8, last_logged_at: "2026-12-01T12:00:00.000Z" },
    };
    render(<PlanView plan={planWithTwoDays()} history={history} unitSystem="metric" />);
    expect(screen.getByText(/Last: 80 kg × 8 \| Best:/)).toBeInTheDocument();
    expect(screen.getByText(/90 kg/)).toBeInTheDocument();
  });

  it("renders a placeholder when the plan has no days at all", () => {
    render(<PlanView plan={{ ...makePlan(), days: [] }} history={{}} unitSystem="metric" />);
    expect(screen.getByText("This plan has no days yet.")).toBeInTheDocument();
  });

  it("shows no form-cues button when the exercise has null form cues", () => {
    const plan: WorkoutPlanFull = {
      ...makePlan(),
      days: [
        {
          ...makeDay({ id: "d", weekday: null, focus: null }),
          // form_cues can be null in raw DB rows; the component guards with ?? [].
          exercises: [{ ...makeWorkoutExercise(), exercise: makeExercise({ form_cues: null as unknown as string[] }) }],
        },
      ],
    };
    render(<PlanView plan={plan} history={{}} unitSystem="metric" />);
    expect(screen.queryByRole("button", { name: /Form cues/ })).not.toBeInTheDocument();
  });

  it("renders a per-day empty message when the active day has no exercises", () => {
    const plan: WorkoutPlanFull = {
      ...makePlan(),
      days: [{ ...makeDay({ id: "d", weekday: null, focus: null }), exercises: [] }],
    };
    render(<PlanView plan={plan} history={{}} unitSystem="metric" />);
    expect(screen.getByText("No exercises on this day.")).toBeInTheDocument();
  });
});

describe("PlanCard", () => {
  it("shows the title, notes, shared date and the day view", () => {
    render(<PlanCard plan={{ ...planWithTwoDays(), title: "Hypertrophy", notes: "4 weeks" }} history={{}} unitSystem="metric" />);
    expect(screen.getByText("Hypertrophy")).toBeInTheDocument();
    expect(screen.getByText("4 weeks")).toBeInTheDocument();
    expect(screen.getByText("Shared Dec 1, 2026")).toBeInTheDocument();
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
  });

  it("falls back to updated_at and omits notes when there are none", () => {
    const plan = { ...planWithTwoDays(), notes: null, published_at: null, updated_at: "2026-10-15T12:00:00.000Z" };
    render(<PlanCard plan={plan} history={{}} unitSystem="metric" />);
    const card = screen.getByText("Strength block").closest("div")!;
    expect(within(card.parentElement as HTMLElement).getByText("Shared Oct 15, 2026")).toBeInTheDocument();
  });
});
