// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makePlan } from "../../helpers/fixtures";

const deletePlanAction = vi.fn();
vi.mock("@/actions/plans", () => ({ deletePlanAction: (input: unknown) => deletePlanAction(input) }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { PlanHeaderActions } = await import("@/components/builder/plan-header-actions");

beforeEach(() => {
  deletePlanAction.mockReset().mockResolvedValue({ ok: true, data: undefined });
  router.push.mockReset();
});

describe("PlanHeaderActions", () => {
  it("shows a Draft chip for a draft plan", () => {
    render(<PlanHeaderActions plan={makePlan({ status: "draft" })} traineeId={IDS.trainee} />);
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });

  it("shows a Shared chip for a published plan", () => {
    render(<PlanHeaderActions plan={makePlan({ status: "published" })} traineeId={IDS.trainee} />);
    expect(screen.getByText("Shared")).toBeInTheDocument();
  });

  it("deletes after confirming and navigates to the trainee", async () => {
    render(<PlanHeaderActions plan={makePlan()} traineeId={IDS.trainee} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete plan" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete plan" }));

    await waitFor(() => expect(deletePlanAction).toHaveBeenCalledWith({ planId: IDS.plan }));
    expect(router.push).toHaveBeenCalledWith(`/trainer/trainees/${IDS.trainee}`);
  });

  it("does not navigate when the delete fails", async () => {
    deletePlanAction.mockResolvedValue({ ok: false, error: "nope" });
    render(<PlanHeaderActions plan={makePlan()} traineeId={IDS.trainee} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete plan" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete plan" }));

    await waitFor(() => expect(deletePlanAction).toHaveBeenCalled());
    expect(router.push).not.toHaveBeenCalled();
  });
});
