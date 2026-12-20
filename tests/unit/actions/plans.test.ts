/** Unit tests for src/actions/plans.ts — one success path per action plus the
 * runAction contract (invalid, trainee, service error) on representative actions. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeDay, makePlan, makeWorkoutExercise } from "../../helpers/fixtures";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  requireActor: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/plans", () => ({
  createPlan: vi.fn(),
  updatePlan: vi.fn(),
  deletePlan: vi.fn(),
  publishPlan: vi.fn(),
  unpublishPlan: vi.fn(),
  addDay: vi.fn(),
  updateDay: vi.fn(),
  deleteDay: vi.fn(),
  addWorkoutExercise: vi.fn(),
  updateWorkoutExercise: vi.fn(),
  removeWorkoutExercise: vi.fn(),
  saveGeneratedPlan: vi.fn(),
}));

import { requireActor } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import * as plans from "@/lib/services/plans";
import {
  addDayAction,
  addWorkoutExerciseAction,
  createPlanAction,
  deleteDayAction,
  deletePlanAction,
  publishPlanAction,
  removeWorkoutExerciseAction,
  saveGeneratedPlanAction,
  unpublishPlanAction,
  updateDayAction,
  updatePlanAction,
  updateWorkoutExerciseAction,
} from "@/actions/plans";

beforeEach(() => {
  vi.mocked(requireActor).mockResolvedValue(makeActor());
});

describe("createPlanAction", () => {
  it("validates and forwards, revalidating both homes", async () => {
    const plan = makePlan();
    vi.mocked(plans.createPlan).mockResolvedValue(plan);

    const result = await createPlanAction({ traineeId: IDS.trainee, title: "Strength" });

    expect(result).toEqual({ ok: true, data: plan });
    expect(plans.createPlan).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ traineeId: IDS.trainee, title: "Strength" }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/trainer", "layout");
    expect(revalidatePath).toHaveBeenCalledWith("/trainee", "layout");
  });

  it("rejects a missing title (fieldErrors), no service call", async () => {
    const result = await createPlanAction({ traineeId: IDS.trainee, title: "" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("title");
    expect(plans.createPlan).not.toHaveBeenCalled();
  });

  it("refuses a trainee before the service runs", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const result = await createPlanAction({ traineeId: IDS.trainee, title: "Strength" });
    expect(result.ok).toBe(false);
    expect(plans.createPlan).not.toHaveBeenCalled();
  });

  it("surfaces a service AppError", async () => {
    vi.mocked(plans.createPlan).mockRejectedValue(new AppError(403, "You are not allowed to do that."));
    const result = await createPlanAction({ traineeId: IDS.trainee, title: "Strength" });
    expect(result).toEqual({ ok: false, error: "You are not allowed to do that.", fieldErrors: undefined });
  });
});

describe("updatePlanAction", () => {
  it("forwards the parsed update", async () => {
    const plan = makePlan({ title: "Renamed" });
    vi.mocked(plans.updatePlan).mockResolvedValue(plan);
    const result = await updatePlanAction({ planId: IDS.plan, title: "Renamed" });
    expect(result).toEqual({ ok: true, data: plan });
    expect(plans.updatePlan).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ planId: IDS.plan, title: "Renamed" }));
  });
});

describe("deletePlanAction", () => {
  it("passes the plan id", async () => {
    vi.mocked(plans.deletePlan).mockResolvedValue(undefined);
    const result = await deletePlanAction({ planId: IDS.plan });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(plans.deletePlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });

  it("rejects a bad plan id, no service call", async () => {
    const result = await deletePlanAction({ planId: "x" });
    expect(result.ok).toBe(false);
    expect(plans.deletePlan).not.toHaveBeenCalled();
  });
});

describe("publish / unpublish", () => {
  it("publishPlanAction passes the plan id", async () => {
    const plan = makePlan({ status: "published" });
    vi.mocked(plans.publishPlan).mockResolvedValue(plan);
    const result = await publishPlanAction({ planId: IDS.plan });
    expect(result).toEqual({ ok: true, data: plan });
    expect(plans.publishPlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });

  it("unpublishPlanAction passes the plan id", async () => {
    const plan = makePlan({ status: "draft" });
    vi.mocked(plans.unpublishPlan).mockResolvedValue(plan);
    const result = await unpublishPlanAction({ planId: IDS.plan });
    expect(result).toEqual({ ok: true, data: plan });
    expect(plans.unpublishPlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });
});

describe("day actions", () => {
  it("addDayAction forwards the parsed day", async () => {
    const day = makeDay();
    vi.mocked(plans.addDay).mockResolvedValue(day);
    const result = await addDayAction({ planId: IDS.plan, dayNumber: 1, title: "Day 1" });
    expect(result).toEqual({ ok: true, data: day });
    expect(plans.addDay).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ planId: IDS.plan, dayNumber: 1, title: "Day 1" }));
  });

  it("updateDayAction forwards the parsed update", async () => {
    const day = makeDay({ title: "Legs" });
    vi.mocked(plans.updateDay).mockResolvedValue(day);
    const result = await updateDayAction({ dayId: IDS.day, title: "Legs" });
    expect(result).toEqual({ ok: true, data: day });
    expect(plans.updateDay).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ dayId: IDS.day, title: "Legs" }));
  });

  it("deleteDayAction passes the day id", async () => {
    vi.mocked(plans.deleteDay).mockResolvedValue(undefined);
    const result = await deleteDayAction({ dayId: IDS.day });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(plans.deleteDay).toHaveBeenCalledWith(expect.anything(), IDS.day);
  });
});

describe("workout-exercise actions", () => {
  it("addWorkoutExerciseAction forwards the parsed row (with defaults)", async () => {
    const we = makeWorkoutExercise();
    vi.mocked(plans.addWorkoutExercise).mockResolvedValue(we);
    const result = await addWorkoutExerciseAction({ dayId: IDS.day, exerciseId: IDS.exercise });
    expect(result).toEqual({ ok: true, data: we });
    expect(plans.addWorkoutExercise).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ dayId: IDS.day, exerciseId: IDS.exercise, targetSets: 3, targetReps: "10", restSeconds: 60 }),
    );
  });

  it("updateWorkoutExerciseAction forwards the parsed update", async () => {
    const we = makeWorkoutExercise({ target_sets: 5 });
    vi.mocked(plans.updateWorkoutExercise).mockResolvedValue(we);
    const result = await updateWorkoutExerciseAction({ id: IDS.workoutExercise, targetSets: 5, targetReps: "5", restSeconds: 120 });
    expect(result).toEqual({ ok: true, data: we });
    expect(plans.updateWorkoutExercise).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: IDS.workoutExercise, targetSets: 5, targetReps: "5", restSeconds: 120 }),
    );
  });

  it("removeWorkoutExerciseAction passes the id", async () => {
    vi.mocked(plans.removeWorkoutExercise).mockResolvedValue(undefined);
    const result = await removeWorkoutExerciseAction({ id: IDS.workoutExercise });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(plans.removeWorkoutExercise).toHaveBeenCalledWith(expect.anything(), IDS.workoutExercise);
  });
});

describe("saveGeneratedPlanAction", () => {
  it("forwards the parsed generated plan", async () => {
    const plan = makePlan({ source: "ai" });
    vi.mocked(plans.saveGeneratedPlan).mockResolvedValue(plan);

    const result = await saveGeneratedPlanAction({
      traineeId: IDS.trainee,
      title: "AI block",
      days: [
        {
          dayNumber: 1,
          title: "Day 1",
          exercises: [{ exerciseId: IDS.exercise, targetSets: 3, targetReps: "10", restSeconds: 60 }],
        },
      ],
    });

    expect(result).toEqual({ ok: true, data: plan });
    expect(plans.saveGeneratedPlan).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ traineeId: IDS.trainee, title: "AI block", source: "ai" }),
    );
  });

  it("rejects a plan with no days", async () => {
    const result = await saveGeneratedPlanAction({ traineeId: IDS.trainee, title: "AI block", days: [] });
    expect(result.ok).toBe(false);
    expect(plans.saveGeneratedPlan).not.toHaveBeenCalled();
  });
});
