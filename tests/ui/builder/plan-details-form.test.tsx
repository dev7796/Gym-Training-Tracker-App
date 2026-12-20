// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makePlan } from "../../helpers/fixtures";

const updatePlanAction = vi.fn();
vi.mock("@/actions/plans", () => ({ updatePlanAction: (input: unknown) => updatePlanAction(input) }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { PlanDetailsForm } = await import("@/components/builder/plan-details-form");

beforeEach(() => {
  updatePlanAction.mockReset().mockResolvedValue({ ok: true, data: makePlan() });
});

describe("PlanDetailsForm", () => {
  it("disables Save until a field changes", async () => {
    render(<PlanDetailsForm plan={makePlan({ title: "Strength block", notes: null })} />);
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Title"), "!");
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });

  it("saves the title with undefined notes when notes are empty", async () => {
    render(<PlanDetailsForm plan={makePlan({ title: "Strength block", notes: null })} />);
    await userEvent.clear(screen.getByLabelText("Title"));
    await userEvent.type(screen.getByLabelText("Title"), "Hypertrophy");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));

    await waitFor(() =>
      expect(updatePlanAction).toHaveBeenCalledWith({ planId: IDS.plan, title: "Hypertrophy", notes: undefined }),
    );
    expect(toast.success).toHaveBeenCalledWith("Plan saved");
  });

  it("sends the notes text when it is filled in", async () => {
    render(<PlanDetailsForm plan={makePlan({ title: "Strength block", notes: null })} />);
    await userEvent.type(screen.getByLabelText("Notes"), "Progress weekly");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));

    await waitFor(() =>
      expect(updatePlanAction).toHaveBeenCalledWith({
        planId: IDS.plan,
        title: "Strength block",
        notes: "Progress weekly",
      }),
    );
  });

  it("shows server field errors", async () => {
    updatePlanAction.mockResolvedValue({
      ok: false,
      error: "Check the fields.",
      fieldErrors: { title: ["Title is required."], notes: ["Too long."] },
    });
    render(<PlanDetailsForm plan={makePlan({ notes: "x" })} />);
    await userEvent.type(screen.getByLabelText("Title"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Title is required.")).toBeInTheDocument();
    expect(screen.getByText("Too long.")).toBeInTheDocument();
  });

  it("shows a pending label while saving", async () => {
    let finish: (value: unknown) => void = () => {};
    updatePlanAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<PlanDetailsForm plan={makePlan()} />);
    await userEvent.type(screen.getByLabelText("Title"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByRole("button", { name: "Saving…" })).toBeDisabled();
    finish({ ok: true, data: makePlan() });
    await waitFor(() => expect(updatePlanAction).toHaveBeenCalled());
  });
});
