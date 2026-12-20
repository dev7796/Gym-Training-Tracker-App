// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeDetails, makeLink, makeMeasurement } from "../../helpers/fixtures";

const respondToLinkAction = vi.fn();
const saveTraineeDetailsAction = vi.fn();
vi.mock("@/actions/roster", () => ({
  respondToLinkAction: (input: unknown) => respondToLinkAction(input),
  saveTraineeDetailsAction: (input: unknown) => saveTraineeDetailsAction(input),
}));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { OverviewTab } = await import("@/components/trainer/overview-tab");

function renderTab(props: Partial<Parameters<typeof OverviewTab>[0]> = {}) {
  return render(
    <OverviewTab
      traineeId="trainee-1"
      unitSystem="metric"
      link={makeLink({ id: "link-1" })}
      details={null}
      measurements={[]}
      badgeCount={0}
      {...props}
    />,
  );
}

beforeEach(() => {
  respondToLinkAction.mockResolvedValue({ ok: true, data: makeLink() });
  saveTraineeDetailsAction.mockResolvedValue({ ok: true, data: makeDetails() });
});

describe("OverviewTab tiles", () => {
  it("shows latest weight, body fat, a signed weight change and the badge count", () => {
    renderTab({
      badgeCount: 4,
      measurements: [
        makeMeasurement({ id: "m1", weight_kg: 80, body_fat_pct: 28 }),
        makeMeasurement({ id: "m2", weight_kg: 78, body_fat_pct: 25 }),
      ],
    });
    expect(screen.getByText("78 kg")).toBeInTheDocument(); // latest weight
    expect(screen.getByText("25%")).toBeInTheDocument(); // latest body fat
    expect(screen.getByText("−2 kg")).toBeInTheDocument(); // lost 2 kg
    expect(screen.getByText("4")).toBeInTheDocument(); // badge count
  });

  it("shows a + sign when weight went up", () => {
    renderTab({
      measurements: [makeMeasurement({ id: "m1", weight_kg: 70 }), makeMeasurement({ id: "m2", weight_kg: 73 })],
    });
    expect(screen.getByText("+3 kg")).toBeInTheDocument();
  });

  it("shows no sign when the weight is unchanged", () => {
    renderTab({
      measurements: [makeMeasurement({ id: "m1", weight_kg: 75 }), makeMeasurement({ id: "m2", weight_kg: 75 })],
    });
    expect(screen.getByText("0 kg")).toBeInTheDocument();
    expect(screen.queryByText("+0 kg")).not.toBeInTheDocument();
    expect(screen.queryByText("−0 kg")).not.toBeInTheDocument();
  });

  it("shows dashes when there is no measurement data", () => {
    renderTab({ measurements: [] });
    // latest weight, body fat and change all dash.
    expect(screen.getAllByText("–").length).toBeGreaterThanOrEqual(3);
  });
});

describe("OverviewTab baseline form", () => {
  it("is empty when there are no stored details", () => {
    renderTab({ details: null });
    expect(screen.getByLabelText(/Height/)).toHaveValue(null);
    expect(screen.getByLabelText(/Target weight/)).toHaveValue(null);
  });

  it("is pre-filled from stored cm/kg converted to the unit system (imperial)", () => {
    renderTab({
      unitSystem: "imperial",
      details: makeDetails({ height_cm: 180, target_weight_kg: 72, fitness_goals: "Lose fat", injury_notes: "Knee", equipment_notes: "Home" }),
    });
    expect(screen.getByLabelText(/Height/)).toHaveValue(70.9); // 180 cm -> in
    expect(screen.getByLabelText(/Target weight/)).toHaveValue(158.7); // 72 kg -> lb
    expect(screen.getByLabelText("Fitness goals")).toHaveValue("Lose fat");
    expect(screen.getByLabelText("Injury notes")).toHaveValue("Knee");
    expect(screen.getByLabelText("Equipment notes")).toHaveValue("Home");
  });

  it("sends the baseline fields and the unit system", async () => {
    renderTab({ details: makeDetails({ height_cm: 170, target_weight_kg: 72, fitness_goals: "", injury_notes: "", equipment_notes: "" }) });
    await userEvent.clear(screen.getByLabelText(/Height/));
    await userEvent.type(screen.getByLabelText(/Height/), "175");
    await userEvent.clear(screen.getByLabelText(/Target weight/));
    await userEvent.type(screen.getByLabelText(/Target weight/), "70");
    await userEvent.type(screen.getByLabelText("Fitness goals"), "Run a 5k");
    await userEvent.type(screen.getByLabelText("Injury notes"), "Left knee");
    await userEvent.type(screen.getByLabelText("Equipment notes"), "Home gym");
    await userEvent.click(screen.getByRole("button", { name: "Save baseline" }));

    await waitFor(() =>
      expect(saveTraineeDetailsAction).toHaveBeenCalledWith({
        traineeId: "trainee-1",
        unitSystem: "metric",
        height: "175",
        targetWeight: "70",
        fitnessGoals: "Run a 5k",
        injuryNotes: "Left knee",
        equipmentNotes: "Home gym",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Baseline saved");
  });

  it("shows per-field errors returned by the server", async () => {
    saveTraineeDetailsAction.mockResolvedValue({
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: { height: ["Too tall."], targetWeight: ["Too heavy."], fitnessGoals: ["Too long."], injuryNotes: ["Nope."], equipmentNotes: ["Nope."] },
    });
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Save baseline" }));
    expect(await screen.findByText("Too tall.")).toBeInTheDocument();
    expect(screen.getByText("Too heavy.")).toBeInTheDocument();
    expect(screen.getByText("Too long.")).toBeInTheDocument();
    expect(screen.getAllByText("Nope.")).toHaveLength(2);
  });
});

describe("OverviewTab archive", () => {
  it("confirms, archives the link and navigates to /trainer on success", async () => {
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Archive trainee" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Archive this trainee?");
    expect(respondToLinkAction).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalledWith({ linkId: "link-1", decision: "archived" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/trainer"));
  });

  it("does not navigate when archiving fails", async () => {
    respondToLinkAction.mockResolvedValue({ ok: false, error: "Nope." });
    renderTab();
    await userEvent.click(screen.getByRole("button", { name: "Archive trainee" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalled());
    expect(router.push).not.toHaveBeenCalled();
  });
});
