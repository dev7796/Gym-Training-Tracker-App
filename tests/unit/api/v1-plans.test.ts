/** Unit tests for the plan, day and workout-exercise routes under /api/v1. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeDay, makePlan, makeWorkoutExercise } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/plans", () => ({
  getPlan: vi.fn(),
  updatePlan: vi.fn(),
  deletePlan: vi.fn(),
  addDay: vi.fn(),
  publishPlan: vi.fn(),
  unpublishPlan: vi.fn(),
  updateDay: vi.fn(),
  deleteDay: vi.fn(),
  addWorkoutExercise: vi.fn(),
  updateWorkoutExercise: vi.fn(),
  removeWorkoutExercise: vi.fn(),
}));

import { getActorFromRequest } from "@/lib/auth";
import * as plans from "@/lib/services/plans";
import { DELETE as planDELETE, GET as planGET, PATCH as planPATCH } from "@/app/api/v1/plans/[planId]/route";
import { POST as daysPOST } from "@/app/api/v1/plans/[planId]/days/route";
import { DELETE as unpublishDELETE, POST as publishPOST } from "@/app/api/v1/plans/[planId]/publish/route";
import { DELETE as dayDELETE, PATCH as dayPATCH } from "@/app/api/v1/days/[dayId]/route";
import { POST as dayExPOST } from "@/app/api/v1/days/[dayId]/exercises/route";
import { DELETE as weDELETE, PATCH as wePATCH } from "@/app/api/v1/workout-exercises/[id]/route";

const planParams = { planId: IDS.plan };
const dayParams = { dayId: IDS.day };
const weParams = { id: IDS.workoutExercise };

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
});

describe("plans/:planId", () => {
  it("GET returns the full plan (any signed-in user)", async () => {
    vi.mocked(plans.getPlan).mockResolvedValue(makePlan() as never);
    const response = await call(planGET, "/api/v1/plans/x", { params: planParams });
    expect(response.status).toBe(200);
    expect(plans.getPlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });

  it("GET returns 400 for a non-uuid id and 401 when signed out", async () => {
    expect((await call(planGET, "/api/v1/plans/x", { params: { planId: "nope" } })).status).toBe(400);
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    expect((await call(planGET, "/api/v1/plans/x", { params: planParams })).status).toBe(401);
    expect(plans.getPlan).not.toHaveBeenCalled();
  });

  it("PATCH (trainer) renames using the URL plan id, not the body", async () => {
    vi.mocked(plans.updatePlan).mockResolvedValue(makePlan({ title: "Renamed" }));
    const response = await call(planPATCH, "/api/v1/plans/x", {
      method: "PATCH",
      params: planParams,
      body: { planId: IDS.day, title: "Renamed" },
    });
    expect(response.status).toBe(200);
    expect(plans.updatePlan).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ planId: IDS.plan, title: "Renamed" }));
  });

  it("PATCH returns 403 for a trainee and 400 for a bad body", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    expect((await call(planPATCH, "/api/v1/plans/x", { method: "PATCH", params: planParams, body: { title: "x" } })).status).toBe(403);
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
    expect((await call(planPATCH, "/api/v1/plans/x", { method: "PATCH", params: planParams, body: { title: "" } })).status).toBe(400);
    expect(plans.updatePlan).not.toHaveBeenCalled();
  });

  it("DELETE (trainer) removes by the URL id", async () => {
    vi.mocked(plans.deletePlan).mockResolvedValue(undefined);
    const response = await call(planDELETE, "/api/v1/plans/x", { method: "DELETE", params: planParams });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: null });
    expect(plans.deletePlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });
});

describe("plans/:planId/days", () => {
  it("POST adds a day with the URL plan id", async () => {
    vi.mocked(plans.addDay).mockResolvedValue(makeDay());
    const response = await call(daysPOST, "/api/v1/plans/x/days", {
      method: "POST",
      params: planParams,
      body: { planId: IDS.day, dayNumber: 1, title: "Day 1" },
    });
    expect(response.status).toBe(200);
    expect(plans.addDay).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ planId: IDS.plan, dayNumber: 1, title: "Day 1" }));
  });

  it("POST returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(daysPOST, "/api/v1/plans/x/days", { method: "POST", params: planParams, body: { dayNumber: 1, title: "Day 1" } });
    expect(response.status).toBe(403);
    expect(plans.addDay).not.toHaveBeenCalled();
  });
});

describe("plans/:planId/publish", () => {
  it("POST publishes by the URL id", async () => {
    vi.mocked(plans.publishPlan).mockResolvedValue(makePlan({ status: "published" }));
    const response = await call(publishPOST, "/api/v1/plans/x/publish", { method: "POST", params: planParams });
    expect(response.status).toBe(200);
    expect(plans.publishPlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });

  it("DELETE unpublishes by the URL id", async () => {
    vi.mocked(plans.unpublishPlan).mockResolvedValue(makePlan({ status: "draft" }));
    const response = await call(unpublishDELETE, "/api/v1/plans/x/publish", { method: "DELETE", params: planParams });
    expect(response.status).toBe(200);
    expect(plans.unpublishPlan).toHaveBeenCalledWith(expect.anything(), IDS.plan);
  });

  it("POST returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(publishPOST, "/api/v1/plans/x/publish", { method: "POST", params: planParams });
    expect(response.status).toBe(403);
    expect(plans.publishPlan).not.toHaveBeenCalled();
  });
});

describe("days/:dayId", () => {
  it("PATCH updates the day with the URL id", async () => {
    vi.mocked(plans.updateDay).mockResolvedValue(makeDay({ title: "Legs" }));
    const response = await call(dayPATCH, "/api/v1/days/x", {
      method: "PATCH",
      params: dayParams,
      body: { dayId: IDS.plan, title: "Legs" },
    });
    expect(response.status).toBe(200);
    expect(plans.updateDay).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ dayId: IDS.day, title: "Legs" }));
  });

  it("PATCH returns 400 for an empty title", async () => {
    const response = await call(dayPATCH, "/api/v1/days/x", { method: "PATCH", params: dayParams, body: { title: "" } });
    expect(response.status).toBe(400);
    expect(plans.updateDay).not.toHaveBeenCalled();
  });

  it("DELETE removes the day by the URL id", async () => {
    vi.mocked(plans.deleteDay).mockResolvedValue(undefined);
    const response = await call(dayDELETE, "/api/v1/days/x", { method: "DELETE", params: dayParams });
    expect(response.status).toBe(200);
    expect(plans.deleteDay).toHaveBeenCalledWith(expect.anything(), IDS.day);
  });

  it("DELETE returns 400 for a non-uuid id", async () => {
    const response = await call(dayDELETE, "/api/v1/days/x", { method: "DELETE", params: { dayId: "nope" } });
    expect(response.status).toBe(400);
    expect(plans.deleteDay).not.toHaveBeenCalled();
  });
});

describe("days/:dayId/exercises", () => {
  it("POST adds a workout exercise with the URL day id", async () => {
    vi.mocked(plans.addWorkoutExercise).mockResolvedValue(makeWorkoutExercise());
    const response = await call(dayExPOST, "/api/v1/days/x/exercises", {
      method: "POST",
      params: dayParams,
      body: { dayId: IDS.plan, exerciseId: IDS.exercise },
    });
    expect(response.status).toBe(200);
    expect(plans.addWorkoutExercise).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ dayId: IDS.day, exerciseId: IDS.exercise }));
  });

  it("POST returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(dayExPOST, "/api/v1/days/x/exercises", { method: "POST", params: dayParams, body: { exerciseId: IDS.exercise } });
    expect(response.status).toBe(403);
    expect(plans.addWorkoutExercise).not.toHaveBeenCalled();
  });
});

describe("workout-exercises/:id", () => {
  it("PATCH updates with the URL id", async () => {
    vi.mocked(plans.updateWorkoutExercise).mockResolvedValue(makeWorkoutExercise({ target_sets: 5 }));
    const response = await call(wePATCH, "/api/v1/workout-exercises/x", {
      method: "PATCH",
      params: weParams,
      body: { id: IDS.plan, targetSets: 5, targetReps: "5", restSeconds: 120 },
    });
    expect(response.status).toBe(200);
    expect(plans.updateWorkoutExercise).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: IDS.workoutExercise, targetSets: 5 }));
  });

  it("PATCH returns 400 for a bad body", async () => {
    const response = await call(wePATCH, "/api/v1/workout-exercises/x", { method: "PATCH", params: weParams, body: { targetSets: 999 } });
    expect(response.status).toBe(400);
    expect(plans.updateWorkoutExercise).not.toHaveBeenCalled();
  });

  it("DELETE removes with the URL id", async () => {
    vi.mocked(plans.removeWorkoutExercise).mockResolvedValue(undefined);
    const response = await call(weDELETE, "/api/v1/workout-exercises/x", { method: "DELETE", params: weParams });
    expect(response.status).toBe(200);
    expect(plans.removeWorkoutExercise).toHaveBeenCalledWith(expect.anything(), IDS.workoutExercise);
  });

  it("DELETE returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(weDELETE, "/api/v1/workout-exercises/x", { method: "DELETE", params: weParams });
    expect(response.status).toBe(403);
    expect(plans.removeWorkoutExercise).not.toHaveBeenCalled();
  });
});
