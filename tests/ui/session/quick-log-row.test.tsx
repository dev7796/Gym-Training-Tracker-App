// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeBadge } from "../../helpers/fixtures";

const logSetAction = vi.fn();
vi.mock("@/actions/sessions", () => ({ logSetAction: (input: unknown) => logSetAction(input) }));
const celebrate = vi.fn();
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => celebrate }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { QuickLogRow } = await import("@/components/session/quick-log-row");

function setup(props: Partial<Parameters<typeof QuickLogRow>[0]> = {}) {
  return render(
    <QuickLogRow
      sessionId={IDS.session}
      exerciseId={IDS.exercise}
      workoutExerciseId={IDS.workoutExercise}
      nextSetNumber={3}
      defaultWeightKg={60}
      defaultUnit="kg"
      bestWeightKg={null}
      {...props}
    />,
  );
}

beforeEach(() => {
  logSetAction.mockReset();
  logSetAction.mockResolvedValue({ ok: true, data: { log: {}, newBadges: [makeBadge()] } });
});

describe("QuickLogRow", () => {
  it("prefills the weight from the default, in kg", () => {
    setup();
    expect(screen.getByLabelText("Weight")).toHaveValue(60);
  });

  it("prefills the weight converted to lb when the unit is imperial", () => {
    setup({ defaultWeightKg: 60, defaultUnit: "lb" });
    expect(screen.getByLabelText("Weight")).toHaveValue(132.3);
    expect(screen.getByRole("button", { name: "lb" })).toHaveAttribute("aria-pressed", "true");
  });

  it("leaves the weight empty when there is no default", () => {
    setup({ defaultWeightKg: null });
    expect(screen.getByLabelText("Weight")).toHaveValue(null);
  });

  it("logs a planned set with the next set number and converts the unit sent", async () => {
    setup();
    await userEvent.type(screen.getByLabelText("Reps"), "8");
    await userEvent.type(screen.getByLabelText("Notes (optional)"), "strong");
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));

    await waitFor(() =>
      expect(logSetAction).toHaveBeenCalledWith({
        sessionId: IDS.session,
        exerciseId: IDS.exercise,
        workoutExerciseId: IDS.workoutExercise,
        setNumber: 3,
        weight: 60,
        unit: "kg",
        reps: 8,
        notes: "strong",
      }),
    );
    expect(celebrate).toHaveBeenCalledWith([makeBadge()]);
    // reps and notes are cleared after a successful log
    expect(screen.getByLabelText("Reps")).toHaveValue(null);
    expect(screen.getByLabelText("Notes (optional)")).toHaveValue("");
  });

  it("omits workoutExerciseId for an unplanned exercise", async () => {
    setup({ workoutExerciseId: undefined });
    await userEvent.type(screen.getByLabelText("Reps"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));

    await waitFor(() => expect(logSetAction).toHaveBeenCalledTimes(1));
    expect(logSetAction.mock.calls[0][0]).toMatchObject({ workoutExerciseId: undefined, notes: undefined });
  });

  it("sends the chosen unit after toggling to lb, converting the shown value", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "lb" }));
    // 60 kg shown as 132.3 lb
    expect(screen.getByLabelText("Weight")).toHaveValue(132.3);

    await userEvent.type(screen.getByLabelText("Reps"), "5");
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));
    await waitFor(() => expect(logSetAction).toHaveBeenCalledTimes(1));
    expect(logSetAction.mock.calls[0][0]).toMatchObject({ weight: 132.3, unit: "lb" });
  });

  it("does nothing when the active unit is clicked again", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "kg" }));
    expect(screen.getByLabelText("Weight")).toHaveValue(60);
    expect(screen.getByRole("button", { name: "kg" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches the unit without converting when the weight is empty", async () => {
    setup({ defaultWeightKg: null });
    await userEvent.click(screen.getByRole("button", { name: "lb" }));
    expect(screen.getByLabelText("Weight")).toHaveValue(null);

    await userEvent.type(screen.getByLabelText("Weight"), "100");
    await userEvent.type(screen.getByLabelText("Reps"), "5");
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));
    await waitFor(() => expect(logSetAction).toHaveBeenCalledTimes(1));
    expect(logSetAction.mock.calls[0][0]).toMatchObject({ unit: "lb", weight: 100 });
  });

  it("cannot log with empty reps (the field is required)", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));
    expect(logSetAction).not.toHaveBeenCalled();
  });

  it("shows the new-best hint only when the entered kg beats the best", async () => {
    setup({ defaultWeightKg: null, bestWeightKg: 50 });
    await userEvent.type(screen.getByLabelText("Weight"), "40");
    expect(screen.queryByText(/New best/)).not.toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("Weight"));
    await userEvent.type(screen.getByLabelText("Weight"), "55");
    expect(screen.getByText(/New best/)).toBeInTheDocument();
  });

  it("keeps the inputs when the log fails", async () => {
    logSetAction.mockResolvedValue({ ok: false, error: "nope" });
    setup();
    await userEvent.type(screen.getByLabelText("Reps"), "8");
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));
    await waitFor(() => expect(logSetAction).toHaveBeenCalled());
    expect(celebrate).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Reps")).toHaveValue(8);
  });

  it("shows a pending label while logging", async () => {
    let finish: (value: unknown) => void = () => {};
    logSetAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    setup();
    await userEvent.type(screen.getByLabelText("Reps"), "8");
    await userEvent.click(screen.getByRole("button", { name: "Log set 3" }));
    expect(await screen.findByRole("button", { name: "Logging…" })).toBeDisabled();
    finish({ ok: true, data: { log: {}, newBadges: [] } });
    expect(await screen.findByRole("button", { name: "Log set 3" })).toBeEnabled();
  });
});
