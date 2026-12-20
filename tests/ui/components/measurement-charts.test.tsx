// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeMeasurement } from "../../helpers/fixtures";

// jsdom has no layout, so recharts is mocked with components that print their props.
interface ChartProps {
  data: Record<string, unknown>[];
  children?: React.ReactNode;
}
interface LineProps {
  dataKey: string;
  name: string;
}
// The axis/tooltip mocks call the formatter callbacks the real recharts would, so those run.
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ data, children }: ChartProps) => (
    <div>
      <span>data:{JSON.stringify(data)}</span>
      {children}
    </div>
  ),
  Line: ({ dataKey, name }: LineProps) => (
    <span>
      line:{dataKey}:{name}
    </span>
  ),
  Legend: () => <span>legend</span>,
  CartesianGrid: () => null,
  XAxis: ({ tickFormatter }: { tickFormatter?: (value: string) => string }) => (
    <span>x:{tickFormatter?.("2026-12-20T12:00:00.000Z")}</span>
  ),
  YAxis: () => null,
  Tooltip: ({
    labelFormatter,
    formatter,
  }: {
    labelFormatter?: (value: unknown) => string;
    formatter?: (value: unknown, name: unknown) => [string, unknown];
  }) => (
    <span>
      t:{String(labelFormatter?.("2026-12-20T12:00:00.000Z"))}:{String(formatter?.(80, "Weight"))}
    </span>
  ),
}));

const { MeasurementCharts } = await import("@/components/measurement-charts");

describe("MeasurementCharts", () => {
  it("shows the empty state when there are no measurements", () => {
    render(<MeasurementCharts measurements={[]} unitSystem="metric" />);
    expect(screen.getByText("No measurements yet")).toBeInTheDocument();
  });

  it("converts values to imperial and keeps nulls null", () => {
    render(
      <MeasurementCharts
        measurements={[
          makeMeasurement({ id: "m0", weight_kg: null, body_fat_pct: null, chest_cm: null }),
          makeMeasurement({ id: "m1", weight_kg: 80, body_fat_pct: 25, chest_cm: null, waist_cm: 90 }),
        ]}
        unitSystem="imperial"
      />,
    );
    const data = screen.getByText(/^data:/).textContent ?? "";
    expect(data).toContain('"weight":null'); // a missing weight stays null
    expect(data).toContain('"weight":176.4'); // 80 kg -> lb
    expect(data).toContain('"waist":35.4'); // 90 cm -> in
    expect(data).toContain('"bodyFat":25'); // percentage is never converted
    expect(data).toContain('"chest":null'); // missing tape value stays null
    expect(screen.getByText("line:weight:Weight")).toBeInTheDocument();
    // A single-series chart has no legend.
    expect(screen.queryByText("legend")).not.toBeInTheDocument();
  });

  it("keeps metric values unconverted", () => {
    render(<MeasurementCharts measurements={[makeMeasurement({ id: "m1", weight_kg: 80 })]} unitSystem="metric" />);
    expect(screen.getByText(/^data:/).textContent).toContain('"weight":80');
  });

  it("renders the body-fat and tape charts with their series and a legend", async () => {
    render(
      <MeasurementCharts
        measurements={[
          makeMeasurement({
            id: "m1",
            weight_kg: 80,
            body_fat_pct: 22,
            chest_cm: 100,
            waist_cm: 90,
            hips_cm: 95,
            arms_cm: 35,
            thighs_cm: 55,
          }),
        ]}
        unitSystem="metric"
      />,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Body fat" }));
    expect(await screen.findByText("line:bodyFat:Body fat")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Measurements" }));
    for (const name of ["Chest", "Waist", "Hips", "Arms", "Thighs"]) {
      expect(await screen.findByText(`line:${name.toLowerCase()}:${name}`)).toBeInTheDocument();
    }
    expect(screen.getByText("legend")).toBeInTheDocument(); // multi-series chart shows a legend
  });

  it("shows the per-chart empty message when a series has no numeric values", async () => {
    render(
      <MeasurementCharts
        measurements={[makeMeasurement({ id: "m1", weight_kg: 80, body_fat_pct: null, chest_cm: null, waist_cm: null, hips_cm: null, arms_cm: null, thighs_cm: null })]}
        unitSystem="metric"
      />,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Body fat" }));
    expect(await screen.findByText("No entries for this yet.")).toBeInTheDocument();
  });
});
