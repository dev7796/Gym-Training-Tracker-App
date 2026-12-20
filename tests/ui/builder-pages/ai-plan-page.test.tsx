// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeDetails, makeExercise, makeMeasurement, makeProfile } from "../../helpers/fixtures";
import { AppError } from "@/lib/errors";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (...a: unknown[]) => requirePageRole(...a) }));
const getTraineeForTrainer = vi.fn();
vi.mock("@/lib/services/roster", () => ({ getTraineeForTrainer: (...a: unknown[]) => getTraineeForTrainer(...a) }));
const listMeasurements = vi.fn();
vi.mock("@/lib/services/measurements", () => ({ listMeasurements: (...a: unknown[]) => listMeasurements(...a) }));
const listExercises = vi.fn();
vi.mock("@/lib/services/exercises", () => ({ listExercises: (...a: unknown[]) => listExercises(...a) }));
const notFound = vi.fn(() => {
  throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
vi.mock("next/navigation", () => ({ notFound }));
const generatorProps = vi.fn();
vi.mock("@/components/builder/ai-plan-generator", () => ({
  AiPlanGenerator: (props: Record<string, unknown>) => {
    generatorProps(props);
    return <div>generator</div>;
  },
}));

const { default: AiPlanPage } = await import("@/app/trainer/trainees/[traineeId]/plans/ai/page");

const overview = {
  link: {} as never,
  trainee: makeProfile({ role: "trainee" }),
  details: makeDetails({ height_cm: 175, fitness_goals: "Gain muscle", injury_notes: "Bad knee", equipment_notes: "Dumbbells" }),
};

beforeEach(() => {
  requirePageRole.mockReset().mockResolvedValue(makeActor());
  getTraineeForTrainer.mockReset().mockResolvedValue(overview);
  listMeasurements.mockReset().mockResolvedValue([makeMeasurement({ weight_kg: 82, body_fat_pct: 18 })]);
  listExercises.mockReset().mockResolvedValue([makeExercise()]);
  generatorProps.mockReset();
  notFound.mockClear();
});

function run(traineeId: string) {
  return AiPlanPage({ params: Promise.resolve({ traineeId }) });
}

describe("AiPlanPage", () => {
  it("builds the facts from the latest measurement and details", async () => {
    render(await run(IDS.trainee));
    expect(generatorProps).toHaveBeenCalledWith(
      expect.objectContaining({
        traineeId: IDS.trainee,
        traineeName: "Ana Trainee",
        unitSystem: "metric",
        facts: { heightCm: 175, weightKg: 82, bodyFatPct: 18, goals: "Gain muscle", injuries: "Bad knee", equipment: "Dumbbells" },
      }),
    );
  });

  it("uses nulls when there are no measurements and no details", async () => {
    getTraineeForTrainer.mockResolvedValue({ ...overview, details: null });
    listMeasurements.mockResolvedValue([]);
    render(await run(IDS.trainee));
    expect(generatorProps).toHaveBeenCalledWith(
      expect.objectContaining({
        facts: { heightCm: null, weightKg: null, bodyFatPct: null, goals: null, injuries: null, equipment: null },
      }),
    );
  });

  it("calls notFound for a non-uuid trainee id before loading", async () => {
    await expect(run("bad")).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(getTraineeForTrainer).not.toHaveBeenCalled();
  });

  it("turns a 404 from a service into notFound", async () => {
    listMeasurements.mockRejectedValue(new AppError(404, "gone"));
    await expect(run(IDS.trainee)).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(notFound).toHaveBeenCalled();
  });
});
