// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Scale } from "lucide-react";
import { CheckInNotice } from "@/components/trainee/check-in-notice";
import { StatTile } from "@/components/trainee/stat-tile";
import { TrainerCard } from "@/components/trainee/trainer-card";
import { BaselineCard } from "@/components/trainee/baseline-card";
import { MeasurementHistoryTable } from "@/components/trainee/measurement-history-table";
import { makeDetails, makeMeasurement } from "../../helpers/fixtures";

describe("CheckInNotice", () => {
  it("tells the trainee their check-in is due", () => {
    render(<CheckInNotice />);
    expect(screen.getByText(/bi-weekly check-in is due/i)).toBeInTheDocument();
  });
});

describe("StatTile", () => {
  it("shows the label and value and no hint by default", () => {
    render(<StatTile label="Current weight" value="80 kg" />);
    expect(screen.getByText("Current weight")).toBeInTheDocument();
    expect(screen.getByText("80 kg")).toBeInTheDocument();
  });

  it("renders the icon and a down-toned hint", () => {
    const { container } = render(
      <StatTile label="Change" value="−2 kg" hint="since first check-in" icon={Scale} tone="down" />,
    );
    const hint = screen.getByText("since first check-in");
    expect(hint).toHaveClass("text-primary");
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("tints the hint red for an up tone", () => {
    render(<StatTile label="Change" value="+2 kg" hint="gaining" tone="up" />);
    expect(screen.getByText("gaining")).toHaveClass("text-destructive");
  });
});

describe("TrainerCard", () => {
  it("shows the trainer name, handle and specialties", () => {
    render(<TrainerCard trainer={{ full_name: "Alex Coach", username: "alex_coach", specialties: "Strength" }} />);
    expect(screen.getByText("Alex Coach")).toBeInTheDocument();
    expect(screen.getByText("@alex_coach")).toBeInTheDocument();
    expect(screen.getByText("Strength")).toBeInTheDocument();
    expect(screen.getByText("AC")).toBeInTheDocument(); // initials
  });

  it("omits specialties when none", () => {
    render(<TrainerCard trainer={{ full_name: "Alex Coach", username: "alex_coach", specialties: null }} />);
    expect(screen.queryByText("Strength")).not.toBeInTheDocument();
  });
});

describe("BaselineCard", () => {
  it("renders nothing when every field is empty", () => {
    const { container } = render(
      <BaselineCard
        details={makeDetails({ height_cm: null, target_weight_kg: null, fitness_goals: null, injury_notes: null, equipment_notes: null })}
        unitSystem="metric"
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows only the fields that have a value, converted to the unit system", () => {
    render(
      <BaselineCard
        details={makeDetails({ height_cm: 180, target_weight_kg: 72, fitness_goals: "Lose fat", injury_notes: null, equipment_notes: "Home gym" })}
        unitSystem="metric"
      />,
    );
    expect(screen.getByText("Height")).toBeInTheDocument();
    expect(screen.getByText("180 cm")).toBeInTheDocument();
    expect(screen.getByText("Target weight")).toBeInTheDocument();
    expect(screen.getByText("72 kg")).toBeInTheDocument();
    expect(screen.getByText("Goals")).toBeInTheDocument();
    expect(screen.getByText("Lose fat")).toBeInTheDocument();
    expect(screen.getByText("Equipment")).toBeInTheDocument();
    expect(screen.getByText("Home gym")).toBeInTheDocument();
    // Injuries row absent when null.
    expect(screen.queryByText("Injuries")).not.toBeInTheDocument();
  });

  it("converts stored cm/kg to imperial", () => {
    render(
      <BaselineCard
        details={makeDetails({ height_cm: 180, target_weight_kg: 72, fitness_goals: null, injury_notes: "Bad knee", equipment_notes: null })}
        unitSystem="imperial"
      />,
    );
    // 180 cm -> 70.9 in, 72 kg -> 158.7 lb
    expect(screen.getByText("70.9 in")).toBeInTheDocument();
    expect(screen.getByText("158.7 lb")).toBeInTheDocument();
    expect(screen.getByText("Injuries")).toBeInTheDocument();
    expect(screen.getByText("Bad knee")).toBeInTheDocument();
    // No stats-only grid absent case: both stats present here.
  });

  it("renders notes-only when no numeric stats exist", () => {
    render(
      <BaselineCard
        details={makeDetails({ height_cm: null, target_weight_kg: null, fitness_goals: "Build muscle", injury_notes: null, equipment_notes: null })}
        unitSystem="metric"
      />,
    );
    expect(screen.getByText("Goals")).toBeInTheDocument();
    expect(screen.queryByText("Height")).not.toBeInTheDocument();
  });
});

describe("MeasurementHistoryTable", () => {
  it("lists rows newest first with converted values and dashes for nulls", () => {
    render(
      <MeasurementHistoryTable
        measurements={[
          makeMeasurement({ id: "m1", measured_at: "2026-11-01T12:00:00.000Z", weight_kg: 80, body_fat_pct: 25, chest_cm: 100, waist_cm: 90, hips_cm: null, arms_cm: null, thighs_cm: null }),
          makeMeasurement({ id: "m2", measured_at: "2026-12-01T12:00:00.000Z", weight_kg: 78, body_fat_pct: null, chest_cm: null, waist_cm: 88, hips_cm: null, arms_cm: null, thighs_cm: null }),
        ]}
        unitSystem="metric"
      />,
    );
    const rows = screen.getAllByRole("row").slice(1); // drop header
    // Newest (Dec 1) first.
    expect(rows[0]).toHaveTextContent("Dec 1, 2026");
    expect(rows[0]).toHaveTextContent("78 kg");
    expect(rows[1]).toHaveTextContent("Nov 1, 2026");
    expect(rows[1]).toHaveTextContent("80 kg");
    // Dashes for null body fat and null lengths in the newest row.
    expect(rows[0]).toHaveTextContent("–");
  });
});
