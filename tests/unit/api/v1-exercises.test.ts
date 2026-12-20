/** Unit tests for /api/v1/exercises and /api/v1/exercises/:id. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeExercise } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/exercises", () => ({
  listExercises: vi.fn(),
  createExercise: vi.fn(),
  updateExercise: vi.fn(),
  deleteExercise: vi.fn(),
}));

import { getActorFromRequest } from "@/lib/auth";
import { createExercise, deleteExercise, listExercises, updateExercise } from "@/lib/services/exercises";
import { GET as listGET, POST as createPOST } from "@/app/api/v1/exercises/route";
import { DELETE as delDELETE, PATCH as editPATCH } from "@/app/api/v1/exercises/[id]/route";

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
});

describe("GET /api/v1/exercises", () => {
  it("parses the category and q filter from the query string", async () => {
    vi.mocked(listExercises).mockResolvedValue([makeExercise()]);
    const response = await call(listGET, "/api/v1/exercises", { query: "?category=chest&q=press" });
    expect(response.status).toBe(200);
    expect(listExercises).toHaveBeenCalledWith(expect.anything(), { category: "chest", q: "press" });
  });

  it("works with no query params", async () => {
    vi.mocked(listExercises).mockResolvedValue([]);
    const response = await call(listGET, "/api/v1/exercises");
    expect(response.status).toBe(200);
    expect(listExercises).toHaveBeenCalledWith(expect.anything(), { category: undefined, q: "" });
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    expect((await call(listGET, "/api/v1/exercises")).status).toBe(401);
  });
});

describe("POST /api/v1/exercises (trainer only)", () => {
  it("creates a custom exercise", async () => {
    vi.mocked(createExercise).mockResolvedValue(makeExercise());
    const response = await call(createPOST, "/api/v1/exercises", { method: "POST", body: { name: "Push Up", category: "chest" } });
    expect(response.status).toBe(200);
    expect(createExercise).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ name: "Push Up", category: "chest" }));
  });

  it("returns 403 for a trainee and 400 for a bad body", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    expect((await call(createPOST, "/api/v1/exercises", { method: "POST", body: { name: "Push Up", category: "chest" } })).status).toBe(403);

    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
    expect((await call(createPOST, "/api/v1/exercises", { method: "POST", body: { category: "chest" } })).status).toBe(400);
    expect(createExercise).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/v1/exercises/:id (trainer only)", () => {
  it("updates with the id from the URL", async () => {
    vi.mocked(updateExercise).mockResolvedValue(makeExercise({ name: "Dips" }));
    const response = await call(editPATCH, "/api/v1/exercises/x", {
      method: "PATCH",
      params: { id: IDS.exercise },
      body: { name: "Dips", category: "chest" },
    });
    expect(response.status).toBe(200);
    expect(updateExercise).toHaveBeenCalledWith(expect.anything(), IDS.exercise, expect.objectContaining({ name: "Dips" }));
  });

  it("returns 400 for a non-uuid id", async () => {
    const response = await call(editPATCH, "/api/v1/exercises/x", {
      method: "PATCH",
      params: { id: "nope" },
      body: { name: "Dips", category: "chest" },
    });
    expect(response.status).toBe(400);
    expect(updateExercise).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/v1/exercises/:id (trainer only)", () => {
  it("deletes by the URL id", async () => {
    vi.mocked(deleteExercise).mockResolvedValue(undefined);
    const response = await call(delDELETE, "/api/v1/exercises/x", { method: "DELETE", params: { id: IDS.exercise } });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: null });
    expect(deleteExercise).toHaveBeenCalledWith(expect.anything(), IDS.exercise);
  });

  it("returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(delDELETE, "/api/v1/exercises/x", { method: "DELETE", params: { id: IDS.exercise } });
    expect(response.status).toBe(403);
    expect(deleteExercise).not.toHaveBeenCalled();
  });
});
