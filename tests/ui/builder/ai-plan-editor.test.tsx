// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../../helpers/fixtures";
import type { GeneratedPlan } from "@/lib/ai/plan-utils";
import type { Exercise } from "@/lib/types";

vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(),
  updateExerciseAction: vi.fn(),
  deleteExerciseAction: vi.fn(),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { AiPlanEditor } = await import("@/components/builder/ai-plan-editor");

const bench = makeExercise({ id: "bench", name: "Bench", category: "chest" });
const press = makeExercise({ id: "press", name: "Overhead Press", category: "shoulders" });
const library: Exercise[] = [bench, press];

function baseDraft(): GeneratedPlan {
  return {
    title: "Plan",
    summary: "A summary.",
    skipped: ["Nordic Curl"],
    days: [
      {
        dayNumber: 1,
        title: "Day 1",
        focus: "Push",
        exercises: [
          { exerciseId: "bench", exerciseName: "Bench", category: "chest", targetSets: 3, targetReps: "10", restSeconds: 60, notes: "n" },
          { exerciseId: "missing", exerciseName: "Mystery Move", category: "legs", targetSets: 4, targetReps: "8", restSeconds: 90, notes: "" },
        ],
      },
      { dayNumber: 2, title: "Day 2", focus: "", exercises: [] },
    ],
  };
}

function Harness({ initial, exercises = library }: { initial: GeneratedPlan; exercises?: Exercise[] }) {
  const [draft, setDraft] = useState(initial);
  return <AiPlanEditor draft={draft} exercises={exercises} onChange={setDraft} />;
}

function exerciseRow(name: string): HTMLElement {
  return screen.getByText(name).closest("div.rounded-xl") as HTMLElement;
}

beforeEach(() => {});

describe("AiPlanEditor", () => {
  it("shows the summary, skipped names, day focus and empty-day text", () => {
    render(<Harness initial={baseDraft()} />);
    expect(screen.getByText("A summary.")).toBeInTheDocument();
    expect(screen.getByText(/Not added \(not in your library\): Nordic Curl/)).toBeInTheDocument();
    expect(screen.getByText("Focus: Push")).toBeInTheDocument();
    expect(screen.getByText("No exercises in this day.")).toBeInTheDocument();
    // the exercise missing from the library still renders its name, with no image
    expect(screen.getByText("Mystery Move")).toBeInTheDocument();
  });

  it("omits the summary and skipped blocks when they are empty", () => {
    render(<Harness initial={{ ...baseDraft(), summary: "", skipped: [] }} />);
    expect(screen.queryByText("A summary.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Not added/)).not.toBeInTheDocument();
  });

  it("edits the plan title and a day title", async () => {
    render(<Harness initial={baseDraft()} />);
    await userEvent.type(screen.getByLabelText("Plan title"), " v2");
    expect(screen.getByLabelText("Plan title")).toHaveValue("Plan v2");

    await userEvent.type(screen.getByLabelText("Day 1 title"), "A");
    expect(screen.getByLabelText("Day 1 title")).toHaveValue("Day 1A");
  });

  it("edits sets, reps, rest and notes, with numeric fallbacks", async () => {
    render(<Harness initial={baseDraft()} />);
    const row = exerciseRow("Bench");
    const [sets, rest] = within(row).getAllByRole("spinbutton");
    const [reps, notes] = within(row).getAllByRole("textbox");

    fireEvent.change(sets, { target: { value: "5" } });
    expect(sets).toHaveValue(5);
    fireEvent.change(sets, { target: { value: "" } }); // empty -> falls back to 1
    expect(sets).toHaveValue(1);

    await userEvent.clear(reps);
    await userEvent.type(reps, "12-15");
    expect(reps).toHaveValue("12-15");

    fireEvent.change(rest, { target: { value: "75" } });
    expect(rest).toHaveValue(75);
    fireEvent.change(rest, { target: { value: "" } }); // empty -> 0
    expect(rest).toHaveValue(0);

    await userEvent.clear(notes);
    await userEvent.type(notes, "deep");
    expect(notes).toHaveValue("deep");
  });

  it("removes an exercise from a day", async () => {
    render(<Harness initial={baseDraft()} />);
    expect(screen.getByText("Mystery Move")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Mystery Move" }));
    expect(screen.queryByText("Mystery Move")).not.toBeInTheDocument();
  });

  it("removes days and shows the all-removed message", async () => {
    render(<Harness initial={baseDraft()} />);
    const dayDeletes = screen.getAllByRole("button", { name: /^Day$/ });
    expect(dayDeletes).toHaveLength(2);
    await userEvent.click(dayDeletes[1]);
    await userEvent.click(screen.getAllByRole("button", { name: /^Day$/ })[0]);
    expect(screen.getByText(/Every day was removed/)).toBeInTheDocument();
  });

  it("adds an exercise to a day with default targets", async () => {
    render(<Harness initial={baseDraft()} />);
    await userEvent.click(screen.getAllByRole("button", { name: /Add exercises/ })[0]);
    const sheet = await screen.findByRole("dialog");
    await userEvent.click(within(sheet).getByText("Shoulders").closest("button") as HTMLElement);
    const pressRow = within(sheet).getByText("Overhead Press").closest("li") as HTMLElement;
    await userEvent.click(within(pressRow).getByRole("button", { name: /Add/ }));
    await userEvent.keyboard("{Escape}"); // close the sheet so only the editor row remains
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    const row = exerciseRow("Overhead Press");
    expect(within(row).getAllByRole("spinbutton")[0]).toHaveValue(3);
  });
});
