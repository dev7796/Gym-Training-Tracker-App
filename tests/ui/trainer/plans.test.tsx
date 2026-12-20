// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutPlanFull } from "@/lib/types";
import { makeDay, makeExercise, makePlan, makeWorkoutExercise } from "../../helpers/fixtures";

const createPlanAction = vi.fn();
const deletePlanAction = vi.fn();
vi.mock("@/actions/plans", () => ({
  createPlanAction: (input: unknown) => createPlanAction(input),
  deletePlanAction: (input: unknown) => deletePlanAction(input),
}));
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

const { PlansTab } = await import("@/components/trainer/plans-tab");
const { NewPlanDialog } = await import("@/components/trainer/new-plan-dialog");

function planFull(overrides: Partial<WorkoutPlanFull> = {}): WorkoutPlanFull {
  const we = { ...makeWorkoutExercise(), exercise: makeExercise() };
  return {
    ...makePlan(),
    days: [{ ...makeDay(), exercises: [we] }],
    ...overrides,
  };
}

beforeEach(() => {
  createPlanAction.mockResolvedValue({ ok: true, data: makePlan({ id: "new-plan-7" }) });
  deletePlanAction.mockResolvedValue({ ok: true, data: undefined });
});

describe("PlansTab", () => {
  it("renders the empty state and the AI link when there are no plans", () => {
    render(<PlansTab traineeId="t1" plans={[]} onNewPlan={vi.fn()} />);
    expect(screen.getByText("No plans yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Generate AI plan/ })).toHaveAttribute("href", "/trainer/trainees/t1/plans/ai");
  });

  it("calls onNewPlan when New plan is clicked", async () => {
    const onNewPlan = vi.fn();
    render(<PlansTab traineeId="t1" plans={[]} onNewPlan={onNewPlan} />);
    await userEvent.click(screen.getByRole("button", { name: /New plan/ }));
    expect(onNewPlan).toHaveBeenCalledTimes(1);
  });

  it("shows status, the AI chip, counts and links to the builder", () => {
    render(
      <PlansTab
        traineeId="t1"
        onNewPlan={vi.fn()}
        plans={[
          planFull({ id: "p-ai", title: "AI Block", status: "published", source: "ai" }),
          planFull({ id: "p-draft", title: "Draft Block", status: "draft", source: "manual", days: [] }),
        ]}
      />,
    );
    expect(screen.getByText("Shared")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("AI")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /AI Block/ })).toHaveAttribute("href", "/trainer/trainees/t1/plans/p-ai");
    // Counts: one day, one exercise on the AI plan.
    expect(screen.getByText(/1 day · 1 exercise/)).toBeInTheDocument();
    // Zero days/exercises on the draft plan.
    expect(screen.getByText(/0 days · 0 exercises/)).toBeInTheDocument();
  });

  it("confirms before deleting and sends the plan id", async () => {
    render(<PlansTab traineeId="t1" onNewPlan={vi.fn()} plans={[planFull({ id: "p-del", title: "Old Plan" })]} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete Old Plan" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete “Old Plan”?");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deletePlanAction).toHaveBeenCalledWith({ planId: "p-del" }));
    expect(toast.success).toHaveBeenCalledWith("Plan deleted");
  });
});

describe("NewPlanDialog", () => {
  it("creates a plan and navigates to its builder on success", async () => {
    render(<NewPlanDialog open onOpenChange={vi.fn()} traineeId="t1" />);
    await userEvent.type(screen.getByLabelText("Plan name"), "Push Pull Legs");
    await userEvent.type(screen.getByLabelText(/Notes/), "6 week block");
    await userEvent.click(screen.getByRole("button", { name: "Create & open" }));

    await waitFor(() => expect(createPlanAction).toHaveBeenCalledWith({ traineeId: "t1", title: "Push Pull Legs", notes: "6 week block" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainer/trainees/t1/plans/new-plan-7"));
  });

  it("does not navigate and shows field errors when creation fails", async () => {
    createPlanAction.mockResolvedValue({ ok: false, error: "bad", fieldErrors: { title: ["Name is required."], notes: ["Notes too long."] } });
    render(<NewPlanDialog open onOpenChange={vi.fn()} traineeId="t1" />);
    await userEvent.type(screen.getByLabelText("Plan name"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Create & open" }));
    expect(await screen.findByText("Name is required.")).toBeInTheDocument();
    expect(screen.getByText("Notes too long.")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("clears the fields when the dialog is closed", async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(<NewPlanDialog open onOpenChange={onOpenChange} traineeId="t1" />);
    await userEvent.type(screen.getByLabelText("Plan name"), "Temp");
    // Close via Escape -> onOpenChange(false) resets fields.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    rerender(<NewPlanDialog open onOpenChange={onOpenChange} traineeId="t1" />);
    expect(screen.getByLabelText("Plan name")).toHaveValue("");
  });
});
