// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requestTrainerAction = vi.fn();
const cancelTrainerRequestAction = vi.fn();
vi.mock("@/actions/roster", () => ({
  requestTrainerAction: (input: unknown) => requestTrainerAction(input),
  cancelTrainerRequestAction: (input: unknown) => cancelTrainerRequestAction(input),
}));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

// Stub the trainer picker: one button picks a trainer, one clears it.
vi.mock("@/components/trainer-picker", () => ({
  TrainerPicker: ({ value, onChange }: { value: { id: string } | null; onChange: (t: unknown) => void }) => (
    <div>
      <span>picked:{value ? value.id : "none"}</span>
      <button type="button" onClick={() => onChange({ id: "trainer-9", full_name: "Coach Nine", username: "coach9" })}>
        pick trainer
      </button>
      <button type="button" onClick={() => onChange(null)}>
        clear trainer
      </button>
    </div>
  ),
}));

const { TrainerRequestCard } = await import("@/components/trainee/trainer-request-card");
const { CancelRequestButton } = await import("@/components/trainee/cancel-request-button");

beforeEach(() => {
  requestTrainerAction.mockResolvedValue({ ok: true, data: {} });
  cancelTrainerRequestAction.mockResolvedValue({ ok: true, data: undefined });
});

describe("TrainerRequestCard", () => {
  it("disables Send until a trainer is picked, then sends { trainerId }", async () => {
    render(<TrainerRequestCard title="Pick your trainer" description="Choose a trainer." />);
    expect(screen.getByText("Pick your trainer")).toBeInTheDocument();

    const send = screen.getByRole("button", { name: /Send request/ });
    expect(send).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "pick trainer" }));
    expect(send).toBeEnabled();

    await userEvent.click(send);
    await waitFor(() => expect(requestTrainerAction).toHaveBeenCalledWith({ trainerId: "trainer-9" }));
    expect(toast.success).toHaveBeenCalledWith("Request sent to your trainer");
  });

  it("re-disables Send when the trainer is cleared", async () => {
    render(<TrainerRequestCard title="t" description="d" />);
    await userEvent.click(screen.getByRole("button", { name: "pick trainer" }));
    expect(screen.getByRole("button", { name: /Send request/ })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "clear trainer" }));
    expect(screen.getByRole("button", { name: /Send request/ })).toBeDisabled();
    expect(requestTrainerAction).not.toHaveBeenCalled();
  });

  it("shows a pending label while the request is in flight", async () => {
    let finish: (v: unknown) => void = () => {};
    requestTrainerAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<TrainerRequestCard title="t" description="d" />);
    await userEvent.click(screen.getByRole("button", { name: "pick trainer" }));
    await userEvent.click(screen.getByRole("button", { name: /Send request/ }));
    expect(await screen.findByRole("button", { name: /Sending.../ })).toBeDisabled();
    finish({ ok: true, data: {} });
    await waitFor(() => expect(screen.getByRole("button", { name: /Send request/ })).toBeInTheDocument());
  });
});

describe("CancelRequestButton", () => {
  it("asks for confirmation before cancelling, then calls the action", async () => {
    render(<CancelRequestButton />);
    await userEvent.click(screen.getByRole("button", { name: /Cancel request/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Cancel this request?");
    expect(cancelTrainerRequestAction).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel request" }));
    await waitFor(() => expect(cancelTrainerRequestAction).toHaveBeenCalledWith(undefined));
    expect(toast.success).toHaveBeenCalledWith("Request cancelled");
  });

  it("does not cancel when the user keeps waiting", async () => {
    render(<CancelRequestButton />);
    await userEvent.click(screen.getByRole("button", { name: /Cancel request/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep waiting" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(cancelTrainerRequestAction).not.toHaveBeenCalled();
  });
});
