// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makePlan } from "../../helpers/fixtures";

const publishPlanAction = vi.fn();
const unpublishPlanAction = vi.fn();
vi.mock("@/actions/plans", () => ({
  publishPlanAction: (input: unknown) => publishPlanAction(input),
  unpublishPlanAction: (input: unknown) => unpublishPlanAction(input),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { ShareControls } = await import("@/components/builder/share-controls");

beforeEach(() => {
  publishPlanAction.mockReset().mockResolvedValue({ ok: true, data: makePlan({ status: "published" }) });
  unpublishPlanAction.mockReset().mockResolvedValue({ ok: true, data: makePlan() });
});

describe("ShareControls", () => {
  it("shows the draft state and publishes after confirming", async () => {
    render(<ShareControls plan={makePlan({ status: "draft" })} traineeName="Ana" />);
    expect(screen.getByText("Not shared yet")).toBeInTheDocument();
    expect(screen.getByText("Ana cannot see this plan while it is a draft.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Share to Trainee/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Share this plan?")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Share" }));

    await waitFor(() => expect(publishPlanAction).toHaveBeenCalledWith({ planId: IDS.plan }));
    expect(toast.success).toHaveBeenCalledWith("Shared with Ana");
  });

  it("does not publish when the trainer cancels", async () => {
    render(<ShareControls plan={makePlan({ status: "draft" })} traineeName="Ana" />);
    await userEvent.click(screen.getByRole("button", { name: /Share to Trainee/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(publishPlanAction).not.toHaveBeenCalled();
  });

  it("shows the shared state and unshares a published plan", async () => {
    render(<ShareControls plan={makePlan({ status: "published" })} traineeName="Ana" />);
    expect(screen.getByText("Shared with Ana")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Unshare" }));
    await waitFor(() => expect(unpublishPlanAction).toHaveBeenCalledWith({ planId: IDS.plan }));
    expect(toast.success).toHaveBeenCalledWith("Moved back to draft");
  });

  it("shows a working label while unsharing", async () => {
    let finish: (value: unknown) => void = () => {};
    unpublishPlanAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<ShareControls plan={makePlan({ status: "published" })} traineeName="Ana" />);

    await userEvent.click(screen.getByRole("button", { name: "Unshare" }));
    expect(await screen.findByRole("button", { name: "Working…" })).toBeDisabled();
    finish({ ok: true, data: makePlan() });
    expect(await screen.findByRole("button", { name: "Unshare" })).toBeEnabled();
  });
});
