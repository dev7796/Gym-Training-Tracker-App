// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeExercise, makePlan, makeProfile } from "../../helpers/fixtures";
import { AppError } from "@/lib/errors";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (...a: unknown[]) => requirePageRole(...a) }));
const getPlan = vi.fn();
vi.mock("@/lib/services/plans", () => ({ getPlan: (...a: unknown[]) => getPlan(...a) }));
const getTraineeForTrainer = vi.fn();
vi.mock("@/lib/services/roster", () => ({ getTraineeForTrainer: (...a: unknown[]) => getTraineeForTrainer(...a) }));
const listExercises = vi.fn();
vi.mock("@/lib/services/exercises", () => ({ listExercises: (...a: unknown[]) => listExercises(...a) }));
const notFound = vi.fn(() => {
  throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
vi.mock("next/navigation", () => ({ notFound }));
const builderProps = vi.fn();
vi.mock("@/components/builder/plan-builder", () => ({
  PlanBuilder: (props: Record<string, unknown>) => {
    builderProps(props);
    return <div>builder</div>;
  },
}));
vi.mock("@/components/builder/plan-header-actions", () => ({ PlanHeaderActions: () => <div>header-actions</div> }));

const { default: PlanBuilderPage } = await import("@/app/trainer/trainees/[traineeId]/plans/[planId]/page");

const overview = { link: {} as never, trainee: makeProfile({ role: "trainee" }), details: null };

beforeEach(() => {
  requirePageRole.mockReset().mockResolvedValue(makeActor());
  getPlan.mockReset().mockResolvedValue(makePlan({ trainee_id: IDS.trainee, title: "Strength block" }));
  getTraineeForTrainer.mockReset().mockResolvedValue(overview);
  listExercises.mockReset().mockResolvedValue([makeExercise()]);
  notFound.mockClear();
});

function run(traineeId: string, planId: string) {
  return PlanBuilderPage({ params: Promise.resolve({ traineeId, planId }) });
}

describe("PlanBuilderPage", () => {
  it("renders the builder for a plan that belongs to the trainee", async () => {
    render(await PlanBuilderPage({ params: Promise.resolve({ traineeId: IDS.trainee, planId: IDS.plan }) }));
    expect(screen.getByRole("heading", { name: "Strength block" })).toBeInTheDocument();
    expect(builderProps).toHaveBeenCalledWith(
      expect.objectContaining({ traineeName: "Ana Trainee", exercises: [makeExercise()] }),
    );
  });

  it("calls notFound when the plan belongs to a different trainee", async () => {
    getPlan.mockResolvedValue(makePlan({ trainee_id: IDS.otherTrainer }));
    await expect(run(IDS.trainee, IDS.plan)).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(notFound).toHaveBeenCalled();
  });

  it("calls notFound for a non-uuid plan id before loading", async () => {
    await expect(run(IDS.trainee, "bad")).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(getPlan).not.toHaveBeenCalled();
  });

  it("calls notFound for a non-uuid trainee id before loading", async () => {
    await expect(run("bad", IDS.plan)).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(getPlan).not.toHaveBeenCalled();
  });

  it("turns a 403 from the plan service into notFound", async () => {
    getPlan.mockRejectedValue(new AppError(403, "no"));
    await expect(run(IDS.trainee, IDS.plan)).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(notFound).toHaveBeenCalled();
  });
});
