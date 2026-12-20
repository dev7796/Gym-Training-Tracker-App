// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeMeasurement } from "../../helpers/fixtures";

const addMeasurementAction = vi.fn();
const deleteMeasurementAction = vi.fn();
vi.mock("@/actions/measurements", () => ({
  addMeasurementAction: (input: unknown) => addMeasurementAction(input),
  deleteMeasurementAction: (input: unknown) => deleteMeasurementAction(input),
}));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const celebrate = vi.fn();
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => celebrate }));

// Stub the charts: print how many measurements and which unit system it got.
vi.mock("@/components/measurement-charts", () => ({
  MeasurementCharts: ({ measurements, unitSystem }: { measurements: unknown[]; unitSystem: string }) => (
    <div data-chart>
      charts:{measurements.length}:{unitSystem}
    </div>
  ),
}));

const { MeasurementsTab } = await import("@/components/trainer/measurements-tab");

function setup() {
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  addMeasurementAction.mockResolvedValue({ ok: true, data: { measurement: makeMeasurement(), newBadges: [{ type: "weight_loss", title: "2 kg down" }] } });
  deleteMeasurementAction.mockResolvedValue({ ok: true, data: undefined });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MeasurementsTab", () => {
  it("defaults the date to today and passes measurements + unit system to the charts", () => {
    render(<MeasurementsTab traineeId="trainee-1" unitSystem="metric" measurements={[makeMeasurement()]} />);
    expect(screen.getByLabelText("Date")).toHaveValue("2026-12-20");
    expect(screen.getByText("charts:1:metric")).toBeInTheDocument();
  });

  it("sends the date through dateInputToIso, the typed numbers and the unit system, then clears and celebrates", async () => {
    const user = setup();
    render(<MeasurementsTab traineeId="trainee-1" unitSystem="imperial" measurements={[]} />);

    await user.type(screen.getByLabelText(/Weight/), "181.9");
    await user.type(screen.getByLabelText(/Body fat/), "22");
    await user.type(screen.getByLabelText("Notes"), "felt good");
    await user.click(screen.getByRole("button", { name: "Save measurement" }));

    await waitFor(() =>
      expect(addMeasurementAction).toHaveBeenCalledWith({
        traineeId: "trainee-1",
        unitSystem: "imperial",
        measuredAt: "2026-12-20T12:00:00.000Z",
        weight: "181.9",
        bodyFatPct: "22",
        chest: "",
        waist: "",
        hips: "",
        arms: "",
        thighs: "",
        notes: "felt good",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Measurement saved");
    // Form cleared on success.
    await waitFor(() => expect(screen.getByLabelText(/Weight/)).toHaveValue(null));
    expect(screen.getByLabelText("Notes")).toHaveValue("");
    // Celebrated the returned badges.
    expect(celebrate).toHaveBeenCalledWith([{ type: "weight_loss", title: "2 kg down" }]);
  });

  it("sends measuredAt undefined when the date field is cleared", async () => {
    const user = setup();
    render(<MeasurementsTab traineeId="trainee-1" unitSystem="metric" measurements={[]} />);
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Save measurement" }));
    await waitFor(() => expect(addMeasurementAction).toHaveBeenCalledWith(expect.objectContaining({ measuredAt: undefined })));
  });

  it("keeps the form and shows field errors on failure", async () => {
    const user = setup();
    addMeasurementAction.mockResolvedValue({
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: { weight: ["Enter a weight."], measuredAt: ["Bad date."] },
    });
    render(<MeasurementsTab traineeId="trainee-1" unitSystem="metric" measurements={[]} />);

    await user.type(screen.getByLabelText(/Weight/), "abc");
    await user.click(screen.getByRole("button", { name: "Save measurement" }));

    expect(await screen.findByText("Enter a weight.")).toBeInTheDocument();
    expect(screen.getByText("Bad date.")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Please check the highlighted fields.");
    // Not cleared: celebrate not called.
    expect(celebrate).not.toHaveBeenCalled();
  });

  it("lists history newest first, converts values and shows dashes for nulls", () => {
    render(
      <MeasurementsTab
        traineeId="trainee-1"
        unitSystem="metric"
        measurements={[
          makeMeasurement({ id: "old", measured_at: "2026-11-01T12:00:00.000Z", weight_kg: 80, body_fat_pct: 25, chest_cm: 100, waist_cm: null, hips_cm: null, arms_cm: null, thighs_cm: null }),
          makeMeasurement({ id: "new", measured_at: "2026-12-01T12:00:00.000Z", weight_kg: null, body_fat_pct: null, chest_cm: null, waist_cm: null, hips_cm: null, arms_cm: null, thighs_cm: null }),
        ]}
      />,
    );
    const bodyRows = screen.getAllByRole("row").filter((r) => within(r).queryAllByRole("columnheader").length === 0);
    expect(bodyRows[0]).toHaveTextContent("Dec 1, 2026");
    expect(bodyRows[1]).toHaveTextContent("Nov 1, 2026");
    expect(bodyRows[1]).toHaveTextContent("80"); // converted weight
    expect(bodyRows[1]).toHaveTextContent("25%");
    // Null weight and null body fat in the newest row show dashes.
    expect(bodyRows[0]).toHaveTextContent("–");
  });

  it("does not render the history section when there are no measurements", () => {
    render(<MeasurementsTab traineeId="trainee-1" unitSystem="metric" measurements={[]} />);
    expect(screen.queryByText("History")).not.toBeInTheDocument();
  });

  it("confirms before deleting and sends the measurement id", async () => {
    const user = setup();
    render(<MeasurementsTab traineeId="trainee-1" unitSystem="metric" measurements={[makeMeasurement({ id: "meas-9" })]} />);

    await user.click(screen.getByRole("button", { name: "Delete measurement" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete this measurement?");
    expect(deleteMeasurementAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteMeasurementAction).toHaveBeenCalledWith({ measurementId: "meas-9" }));
    expect(toast.success).toHaveBeenCalledWith("Measurement deleted");
  });
});
