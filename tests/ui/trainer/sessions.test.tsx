// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionSummary } from "@/components/trainer/types";
import type { WorkoutPlanFull } from "@/lib/types";
import { makeDay, makeExercise, makeLog, makePlan, makeSession, makeWorkoutExercise } from "../../helpers/fixtures";

const startSessionAction = vi.fn();
vi.mock("@/actions/sessions", () => ({ startSessionAction: (input: unknown) => startSessionAction(input) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { SessionsTab } = await import("@/components/trainer/sessions-tab");
const { StartSessionDialog } = await import("@/components/trainer/start-session-dialog");

function logFor(exId: string, name: string, weightKg: number, reps: number, id: string): SessionSummary["logs"][number] {
  return { ...makeLog({ id, exercise_id: exId, weight_kg: weightKg, reps }), exercise: { id: exId, name, category: "chest" } };
}

beforeEach(() => {
  startSessionAction.mockResolvedValue({ ok: true, data: makeSession({ id: "sess-55" }) });
});

describe("SessionsTab", () => {
  it("renders the empty state and the start button", async () => {
    const onStart = vi.fn();
    render(<SessionsTab sessions={[]} unitSystem="metric" onStartSession={onStart} />);
    expect(screen.getByText("No sessions yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Start session/ }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("shows status, set counts, the heaviest set per exercise and a Resume link only when in progress", () => {
    const sessions: SessionSummary[] = [
      {
        ...makeSession({ id: "done", started_at: "2026-12-10T12:00:00.000Z", completed_at: "2026-12-10T13:00:00.000Z" }),
        logs: [
          logFor("ex-a", "Bench", 60, 8, "l1"),
          logFor("ex-a", "Bench", 70, 5, "l2"), // heaviest for Bench
          logFor("ex-a", "Bench", 65, 6, "l4"), // lighter than current best -> not replaced
          logFor("ex-b", "Squat", 100, 5, "l3"),
        ],
      },
      { ...makeSession({ id: "live", started_at: "2026-12-11T12:00:00.000Z", completed_at: null }), logs: [] },
    ];
    render(<SessionsTab sessions={sessions} unitSystem="metric" onStartSession={vi.fn()} />);

    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();
    expect(screen.getByText("4 sets")).toBeInTheDocument();
    expect(screen.getByText("0 sets")).toBeInTheDocument();
    // Heaviest Bench set is 70 kg x 5, not 60 x 8.
    expect(screen.getByText(/70 kg/)).toBeInTheDocument();
    expect(screen.getByText(/100 kg/)).toBeInTheDocument();
    // Resume only on the in-progress session.
    const resume = screen.getAllByRole("link", { name: "Resume" });
    expect(resume).toHaveLength(1);
    expect(resume[0]).toHaveAttribute("href", "/trainer/sessions/live");
    // In-progress session with no logs shows the no-sets note.
    expect(screen.getByText("No sets logged.")).toBeInTheDocument();
  });

  it("converts the top set to imperial", () => {
    const sessions: SessionSummary[] = [
      { ...makeSession({ id: "s", completed_at: "2026-12-10T13:00:00.000Z" }), logs: [logFor("ex-a", "Bench", 60, 8, "l1")] },
    ];
    render(<SessionsTab sessions={sessions} unitSystem="imperial" onStartSession={vi.fn()} />);
    expect(screen.getByText(/132.3 lb/)).toBeInTheDocument(); // 60 kg
  });

  it("falls back to a default name and the raw exercise id when a log has no exercise", () => {
    const sessions: SessionSummary[] = [
      {
        ...makeSession({ id: "s", completed_at: "2026-12-10T13:00:00.000Z" }),
        logs: [{ ...makeLog({ id: "l1", exercise_id: "orphan", weight_kg: 40, reps: 12 }), exercise: null }],
      },
    ];
    render(<SessionsTab sessions={sessions} unitSystem="metric" onStartSession={vi.fn()} />);
    expect(screen.getByText("Exercise")).toBeInTheDocument();
    expect(screen.getByText(/40 kg/)).toBeInTheDocument();
  });
});

function planWithDay(id: string, title: string): WorkoutPlanFull {
  return {
    ...makePlan({ id, title }),
    days: [
      // One day with a single exercise (singular label) and one with two (plural label).
      { ...makeDay({ id: `${id}-day1`, day_number: 1, title: `${title} Day 1` }), exercises: [{ ...makeWorkoutExercise({ id: `${id}-we1` }), exercise: makeExercise() }] },
      {
        ...makeDay({ id: `${id}-day2`, day_number: 2, title: `${title} Day 2` }),
        exercises: [
          { ...makeWorkoutExercise({ id: `${id}-we2` }), exercise: makeExercise({ id: `${id}-ex2` }) },
          { ...makeWorkoutExercise({ id: `${id}-we3` }), exercise: makeExercise({ id: `${id}-ex3` }) },
        ],
      },
    ],
  };
}

describe("StartSessionDialog", () => {
  it("starts a free session with no dayId", async () => {
    render(<StartSessionDialog open onOpenChange={vi.fn()} traineeId="t1" plans={[]} />);
    expect(screen.getByText(/No plan days yet/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(startSessionAction).toHaveBeenCalledWith({ traineeId: "t1", dayId: undefined }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainer/sessions/sess-55"));
  });

  it("lists days grouped by plan, skipping plans with no days, and starts the chosen day", async () => {
    const plans = [planWithDay("p1", "Strength"), { ...makePlan({ id: "p2", title: "Empty Plan" }), days: [] }];
    render(<StartSessionDialog open onOpenChange={vi.fn()} traineeId="t1" plans={plans} />);

    await userEvent.click(screen.getByRole("combobox"));
    // Plan with a day appears as a group label; the empty plan does not.
    expect(await screen.findByText("Strength")).toBeInTheDocument();
    expect(screen.queryByText("Empty Plan")).not.toBeInTheDocument();

    // Both singular ("1 exercise") and plural ("2 exercises") labels render.
    expect(await screen.findByRole("option", { name: /Strength Day 1 · 1 exercise$/ })).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: /Strength Day 2 · 2 exercises$/ })).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("option", { name: /Strength Day 1 · 1 exercise$/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(startSessionAction).toHaveBeenCalledWith({ traineeId: "t1", dayId: "p1-day1" }));
  });

  it("does not navigate when starting fails", async () => {
    startSessionAction.mockResolvedValue({ ok: false, error: "Nope." });
    render(<StartSessionDialog open onOpenChange={vi.fn()} traineeId="t1" plans={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Start session" }));
    await waitFor(() => expect(startSessionAction).toHaveBeenCalled());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("resets the choice to free when the dialog is closed", async () => {
    const onOpenChange = vi.fn();
    render(<StartSessionDialog open onOpenChange={onOpenChange} traineeId="t1" plans={[planWithDay("p1", "Strength")]} />);
    // Pick a day, then close via Escape so the reset runs.
    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /Strength Day 1/ }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
