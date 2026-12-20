/**
 * Unit tests for the /api/v1/trainees/:traineeId/** routes and the
 * /api/v1/trainees/:traineeId route itself.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeBadge, makeDetails, makeMeasurement, makePlan, makeSession } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/roster", () => ({
  assertCanReadTrainee: vi.fn(async () => {}),
  getTraineeForTrainer: vi.fn(),
  saveTraineeDetails: vi.fn(),
}));
vi.mock("@/lib/services/badges", () => ({ listBadges: vi.fn() }));
vi.mock("@/lib/services/measurements", () => ({ listMeasurements: vi.fn(), addMeasurement: vi.fn() }));
vi.mock("@/lib/services/plans", () => ({
  listPlans: vi.fn(),
  listPublishedPlans: vi.fn(),
  createPlan: vi.fn(),
  saveGeneratedPlan: vi.fn(),
}));
vi.mock("@/lib/services/sessions", () => ({ listSessions: vi.fn(), startSession: vi.fn() }));

import { getActorFromRequest } from "@/lib/auth";
import { assertCanReadTrainee, getTraineeForTrainer, saveTraineeDetails } from "@/lib/services/roster";
import { listBadges } from "@/lib/services/badges";
import { addMeasurement, listMeasurements } from "@/lib/services/measurements";
import { createPlan, listPlans, listPublishedPlans, saveGeneratedPlan } from "@/lib/services/plans";
import { listSessions, startSession } from "@/lib/services/sessions";
import { GET as badgesGET } from "@/app/api/v1/trainees/[traineeId]/badges/route";
import { GET as measGET, POST as measPOST } from "@/app/api/v1/trainees/[traineeId]/measurements/route";
import { GET as plansGET, POST as plansPOST } from "@/app/api/v1/trainees/[traineeId]/plans/route";
import { GET as sessGET, POST as sessPOST } from "@/app/api/v1/trainees/[traineeId]/sessions/route";
import { GET as traineeGET, PATCH as traineePATCH } from "@/app/api/v1/trainees/[traineeId]/route";

const P = { traineeId: IDS.trainee };

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
});

describe("GET badges", () => {
  it("reads the trainee after an access check and returns the badges", async () => {
    vi.mocked(listBadges).mockResolvedValue([makeBadge()]);
    const response = await call(badgesGET, "/api/v1/trainees/x/badges", { params: P });
    expect(response.status).toBe(200);
    expect((await body(response)).data).toHaveLength(1);
    expect(assertCanReadTrainee).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
    expect(listBadges).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
  });

  it("returns 400 for a non-uuid trainee id, with no access check", async () => {
    const response = await call(badgesGET, "/api/v1/trainees/x/badges", { params: { traineeId: "nope" } });
    expect(response.status).toBe(400);
    expect(assertCanReadTrainee).not.toHaveBeenCalled();
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    const response = await call(badgesGET, "/api/v1/trainees/x/badges", { params: P });
    expect(response.status).toBe(401);
  });
});

describe("measurements", () => {
  it("GET lists after an access check", async () => {
    vi.mocked(listMeasurements).mockResolvedValue([makeMeasurement()]);
    const response = await call(measGET, "/api/v1/trainees/x/measurements", { params: P });
    expect(response.status).toBe(200);
    expect(listMeasurements).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
  });

  it("POST (trainer) uses the trainee id from the URL, not the body", async () => {
    vi.mocked(addMeasurement).mockResolvedValue({ measurement: makeMeasurement(), newBadges: [] });
    const response = await call(measPOST, "/api/v1/trainees/x/measurements", {
      method: "POST",
      params: P,
      body: { traineeId: IDS.otherTrainer, unitSystem: "metric", weight: 80 },
    });
    expect(response.status).toBe(200);
    expect(addMeasurement).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ traineeId: IDS.trainee }));
  });

  it("POST returns 403 for a trainee and never calls the service", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(measPOST, "/api/v1/trainees/x/measurements", {
      method: "POST",
      params: P,
      body: { unitSystem: "metric", weight: 80 },
    });
    expect(response.status).toBe(403);
    expect(addMeasurement).not.toHaveBeenCalled();
  });

  it("POST returns 400 for an invalid body", async () => {
    const response = await call(measPOST, "/api/v1/trainees/x/measurements", {
      method: "POST",
      params: P,
      body: { unitSystem: "metric" },
    });
    expect(response.status).toBe(400);
    expect(addMeasurement).not.toHaveBeenCalled();
  });
});

describe("plans", () => {
  it("GET gives a trainee the published plans", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    vi.mocked(listPublishedPlans).mockResolvedValue([]);
    const response = await call(plansGET, "/api/v1/trainees/x/plans", { params: P });
    expect(response.status).toBe(200);
    expect(listPublishedPlans).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
    expect(listPlans).not.toHaveBeenCalled();
  });

  it("GET gives a trainer all plans", async () => {
    vi.mocked(listPlans).mockResolvedValue([makePlan()]);
    const response = await call(plansGET, "/api/v1/trainees/x/plans", { params: P });
    expect(response.status).toBe(200);
    expect(listPlans).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
    expect(listPublishedPlans).not.toHaveBeenCalled();
  });

  it("POST with a days array saves a generated plan", async () => {
    vi.mocked(saveGeneratedPlan).mockResolvedValue(makePlan({ source: "ai" }));
    const response = await call(plansPOST, "/api/v1/trainees/x/plans", {
      method: "POST",
      params: P,
      body: {
        title: "AI block",
        days: [{ dayNumber: 1, title: "Day 1", exercises: [{ exerciseId: IDS.exercise, targetSets: 3, targetReps: "10", restSeconds: 60 }] }],
      },
    });
    expect(response.status).toBe(200);
    expect(saveGeneratedPlan).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ traineeId: IDS.trainee, title: "AI block" }));
    expect(createPlan).not.toHaveBeenCalled();
  });

  it("POST without days creates a plain plan", async () => {
    vi.mocked(createPlan).mockResolvedValue(makePlan());
    const response = await call(plansPOST, "/api/v1/trainees/x/plans", {
      method: "POST",
      params: P,
      body: { title: "Manual block" },
    });
    expect(response.status).toBe(200);
    expect(createPlan).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ traineeId: IDS.trainee, title: "Manual block" }));
    expect(saveGeneratedPlan).not.toHaveBeenCalled();
  });

  it("POST returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(plansPOST, "/api/v1/trainees/x/plans", { method: "POST", params: P, body: { title: "x" } });
    expect(response.status).toBe(403);
    expect(createPlan).not.toHaveBeenCalled();
  });
});

describe("sessions", () => {
  it("GET lists past sessions after an access check", async () => {
    vi.mocked(listSessions).mockResolvedValue([]);
    const response = await call(sessGET, "/api/v1/trainees/x/sessions", { params: P });
    expect(response.status).toBe(200);
    expect(listSessions).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
  });

  it("POST (trainer) starts a session with the URL trainee id", async () => {
    vi.mocked(startSession).mockResolvedValue(makeSession());
    const response = await call(sessPOST, "/api/v1/trainees/x/sessions", {
      method: "POST",
      params: P,
      body: { traineeId: IDS.otherTrainer, dayId: IDS.day },
    });
    expect(response.status).toBe(200);
    expect(startSession).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ traineeId: IDS.trainee, dayId: IDS.day }));
  });

  it("POST returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(sessPOST, "/api/v1/trainees/x/sessions", { method: "POST", params: P, body: {} });
    expect(response.status).toBe(403);
    expect(startSession).not.toHaveBeenCalled();
  });
});

describe("GET/PATCH /trainees/:traineeId (trainer only)", () => {
  it("GET returns the trainer's view of the trainee", async () => {
    vi.mocked(getTraineeForTrainer).mockResolvedValue({ profile: makeActor().profile } as never);
    const response = await call(traineeGET, "/api/v1/trainees/x", { params: P });
    expect(response.status).toBe(200);
    expect(getTraineeForTrainer).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
  });

  it("GET returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(traineeGET, "/api/v1/trainees/x", { params: P });
    expect(response.status).toBe(403);
    expect(getTraineeForTrainer).not.toHaveBeenCalled();
  });

  it("GET returns 400 for a non-uuid id", async () => {
    const response = await call(traineeGET, "/api/v1/trainees/x", { params: { traineeId: "nope" } });
    expect(response.status).toBe(400);
    expect(getTraineeForTrainer).not.toHaveBeenCalled();
  });

  it("PATCH saves baseline details with the URL trainee id", async () => {
    vi.mocked(saveTraineeDetails).mockResolvedValue(makeDetails());
    const response = await call(traineePATCH, "/api/v1/trainees/x", {
      method: "PATCH",
      params: P,
      body: { traineeId: IDS.otherTrainer, unitSystem: "metric", height: 180 },
    });
    expect(response.status).toBe(200);
    expect(saveTraineeDetails).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ traineeId: IDS.trainee, height: 180 }));
  });

  it("PATCH returns 400 for an invalid body", async () => {
    const response = await call(traineePATCH, "/api/v1/trainees/x", {
      method: "PATCH",
      params: P,
      body: { unitSystem: "nope" },
    });
    expect(response.status).toBe(400);
    expect(saveTraineeDetails).not.toHaveBeenCalled();
  });
});
