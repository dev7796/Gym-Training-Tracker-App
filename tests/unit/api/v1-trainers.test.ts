/** Unit tests for src/app/api/v1/trainers/route.ts (public GET, user POST). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeLink } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/roster", () => ({
  findTrainerByCode: vi.fn(),
  requestTrainer: vi.fn(),
  searchTrainers: vi.fn(),
}));

import { getActorFromRequest } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { findTrainerByCode, requestTrainer, searchTrainers } from "@/lib/services/roster";
import { GET, POST } from "@/app/api/v1/trainers/route";

const trainer = { id: IDS.trainer, full_name: "Alex Coach", username: "alex_coach" };

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(null);
  vi.mocked(searchTrainers).mockResolvedValue([trainer as never]);
  vi.mocked(findTrainerByCode).mockResolvedValue(trainer);
});

describe("GET /api/v1/trainers (public, directory limited)", () => {
  it("searches by ?q= when there is no code, even signed out", async () => {
    const response = await call(GET, "/api/v1/trainers", { query: "?q=alex" });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: [trainer] });
    expect(searchTrainers).toHaveBeenCalledWith("alex");
    expect(enforceRateLimit).toHaveBeenCalledWith("directory", "203.0.113.7");
  });

  it("does an exact lookup for ?code= and wraps a hit in an array", async () => {
    const response = await call(GET, "/api/v1/trainers", { query: "?code=ABCD1234" });
    expect(await body(response)).toEqual({ data: [trainer] });
    expect(findTrainerByCode).toHaveBeenCalledWith("ABCD1234");
    expect(searchTrainers).not.toHaveBeenCalled();
  });

  it("returns [] for an unknown code", async () => {
    vi.mocked(findTrainerByCode).mockResolvedValue(null);
    const response = await call(GET, "/api/v1/trainers", { query: "?code=NOPE" });
    expect(await body(response)).toEqual({ data: [] });
  });

  it("returns [] for an empty code without a lookup", async () => {
    const response = await call(GET, "/api/v1/trainers", { query: "?code=" });
    expect(await body(response)).toEqual({ data: [] });
    expect(findTrainerByCode).not.toHaveBeenCalled();
  });

  it("searches with an empty string when no q param is present at all", async () => {
    const response = await call(GET, "/api/v1/trainers");
    expect(response.status).toBe(200);
    expect(searchTrainers).toHaveBeenCalledWith("");
  });
});

describe("POST /api/v1/trainers (needs a session)", () => {
  it("returns 401 when signed out", async () => {
    const response = await call(POST, "/api/v1/trainers", { method: "POST", body: { trainerId: IDS.trainer } });
    expect(response.status).toBe(401);
    expect(requestTrainer).not.toHaveBeenCalled();
  });

  it("lets a signed-in trainee request a trainer", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    vi.mocked(requestTrainer).mockResolvedValue(makeLink({ status: "pending" }));

    const response = await call(POST, "/api/v1/trainers", { method: "POST", body: { code: "ABCD1234" } });

    expect(response.status).toBe(200);
    expect(requestTrainer).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ code: "ABCD1234" }));
  });

  it("returns 400 for a body with neither trainerId nor code", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(POST, "/api/v1/trainers", { method: "POST", body: {} });
    expect(response.status).toBe(400);
    expect(requestTrainer).not.toHaveBeenCalled();
  });
});
