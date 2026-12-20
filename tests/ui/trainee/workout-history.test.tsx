// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WorkoutHistory } from "@/components/trainee/workout-history";
import type { SessionSummary } from "@/lib/services/sessions";
import { makeLog, makeSession } from "../../helpers/fixtures";

function logWith(overrides: Parameters<typeof makeLog>[0] & { exName?: string; exId?: string | null }): SessionSummary["logs"][number] {
  const { exName, exId, ...rest } = overrides;
  const log = makeLog(rest);
  return {
    ...log,
    exercise: exId === null ? null : { id: exId ?? log.exercise_id, name: exName ?? "Bench Press", category: "chest" },
  } as SessionSummary["logs"][number];
}

describe("WorkoutHistory", () => {
  it("renders the empty state with no sessions", () => {
    render(<WorkoutHistory sessions={[]} unitSystem="metric" />);
    expect(screen.getByText("No workouts logged yet")).toBeInTheDocument();
  });

  it("groups sets per exercise in the trainee's units and shows status chips", () => {
    const sessions: SessionSummary[] = [
      {
        ...makeSession({ id: "s1", started_at: "2026-12-10T12:00:00.000Z", completed_at: "2026-12-10T13:00:00.000Z" }),
        logs: [
          logWith({ id: "l1", exercise_id: "ex-a", exName: "Bench Press", weight_kg: 60, reps: 8, set_number: 1 }),
          logWith({ id: "l2", exercise_id: "ex-a", exName: "Bench Press", weight_kg: 65, reps: 6, set_number: 2 }),
          logWith({ id: "l3", exercise_id: "ex-b", exName: "Squat", weight_kg: 100, reps: 5, set_number: 1 }),
        ],
      },
    ];
    render(<WorkoutHistory sessions={sessions} unitSystem="metric" />);
    expect(screen.getByText("Dec 10, 2026")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
    expect(screen.getByText("60 kg × 8, 65 kg × 6")).toBeInTheDocument();
    expect(screen.getByText("Squat")).toBeInTheDocument();
    expect(screen.getByText("100 kg × 5")).toBeInTheDocument();
  });

  it("converts to imperial, shows In progress, uses a fallback name, and the no-sets message", () => {
    const sessions: SessionSummary[] = [
      {
        ...makeSession({ id: "s-inprog", started_at: "2026-12-11T12:00:00.000Z", completed_at: null }),
        logs: [logWith({ id: "l4", exercise_id: "ex-x", exId: null, weight_kg: 50, reps: 10, set_number: 1 })],
      },
      { ...makeSession({ id: "s-empty", started_at: "2026-12-12T12:00:00.000Z", completed_at: null }), logs: [] },
    ];
    render(<WorkoutHistory sessions={sessions} unitSystem="imperial" />);
    expect(screen.getAllByText("In progress")).toHaveLength(2);
    // Fallback name when exercise is null.
    expect(screen.getByText("Exercise")).toBeInTheDocument();
    // 50 kg -> 110.2 lb.
    expect(screen.getByText("110.2 lb × 10")).toBeInTheDocument();
    expect(screen.getByText("No sets logged.")).toBeInTheDocument();
  });
});
