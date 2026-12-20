// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeDay } from "../../helpers/fixtures";

const addDayAction = vi.fn();
vi.mock("@/actions/plans", () => ({ addDayAction: (input: unknown) => addDayAction(input) }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { AddDayDialog } = await import("@/components/builder/add-day-dialog");

beforeEach(() => {
  addDayAction.mockReset().mockResolvedValue({ ok: true, data: makeDay() });
});

describe("AddDayDialog", () => {
  it("disables the trigger when the plan is full", () => {
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={null} />);
    expect(screen.getByRole("button", { name: /Add day/ })).toBeDisabled();
  });

  it("proposes the next free day with a plain default title and adds it", async () => {
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={3} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("This will be day 3.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Day 3");

    await userEvent.click(within(dialog).getByRole("button", { name: "Add day" }));
    await waitFor(() =>
      expect(addDayAction).toHaveBeenCalledWith({
        planId: IDS.plan,
        dayNumber: 3,
        title: "Day 3",
        weekday: undefined,
        focus: undefined,
      }),
    );
    // closes on success
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("updates the default title with the chosen weekday and sends weekday and focus", async () => {
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={2} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");

    await userEvent.click(within(dialog).getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Monday" }));
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Day 2 / Monday");

    await userEvent.type(within(dialog).getByLabelText("Focus (optional)"), "Push");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add day" }));

    await waitFor(() =>
      expect(addDayAction).toHaveBeenCalledWith({
        planId: IDS.plan,
        dayNumber: 2,
        title: "Day 2 / Monday",
        weekday: 1,
        focus: "Push",
      }),
    );
  });

  it("keeps an edited title when the weekday is chosen afterwards", async () => {
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={2} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");

    const title = within(dialog).getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Leg day");
    await userEvent.click(within(dialog).getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Tuesday" }));

    expect(title).toHaveValue("Leg day");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add day" }));
    await waitFor(() =>
      expect(addDayAction).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Leg day", weekday: 2 }),
      ),
    );
  });

  it("resets the default title when the weekday is cleared", async () => {
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={2} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");

    await userEvent.click(within(dialog).getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Monday" }));
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Day 2 / Monday");

    await userEvent.click(within(dialog).getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "No weekday" }));
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Day 2");
  });

  it("stays open when the add fails", async () => {
    addDayAction.mockResolvedValue({ ok: false, error: "nope" });
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={2} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add day" }));

    await waitFor(() => expect(addDayAction).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows a pending label while adding", async () => {
    let finish: (value: unknown) => void = () => {};
    addDayAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<AddDayDialog planId={IDS.plan} nextDayNumber={1} />);
    await userEvent.click(screen.getByRole("button", { name: /Add day/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add day" }));

    expect(await screen.findByRole("button", { name: "Adding…" })).toBeDisabled();
    finish({ ok: true, data: makeDay() });
    await waitFor(() => expect(addDayAction).toHaveBeenCalled());
  });
});
