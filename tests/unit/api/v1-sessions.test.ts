/** Unit tests for /api/v1/sessions/:sessionId and /api/v1/session-logs/:logId. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeLog, makeSession } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/sessions", () => ({
  getSessionView: vi.fn(),
  logSet: vi.fn(),
  completeSession: vi.fn(),
  deleteLog: vi.fn(),
}));

import { getActorFromRequest } from "@/lib/auth";
import { completeSession, deleteLog, getSessionView, logSet } from "@/lib/services/sessions";
import { GET as sessGET, PATCH as sessPATCH, POST as sessPOST } from "@/app/api/v1/sessions/[sessionId]/route";
import { DELETE as logDELETE } from "@/app/api/v1/session-logs/[logId]/route";

const sp = { sessionId: IDS.session };

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
});

describe("sessions/:sessionId (trainer only)", () => {
  it("GET returns the live tracker view", async () => {
    vi.mocked(getSessionView).mockResolvedValue({ session: makeSession() } as never);
    const response = await call(sessGET, "/api/v1/sessions/x", { params: sp });
    expect(response.status).toBe(200);
    expect(getSessionView).toHaveBeenCalledWith(expect.anything(), IDS.session);
  });

  it("GET returns 403 for a trainee and 400 for a bad id", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    expect((await call(sessGET, "/api/v1/sessions/x", { params: sp })).status).toBe(403);
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
    expect((await call(sessGET, "/api/v1/sessions/x", { params: { sessionId: "nope" } })).status).toBe(400);
    expect(getSessionView).not.toHaveBeenCalled();
  });

  it("POST logs a set with the URL session id, not the body", async () => {
    vi.mocked(logSet).mockResolvedValue({ log: makeLog(), newBadges: [] });
    const response = await call(sessPOST, "/api/v1/sessions/x", {
      method: "POST",
      params: sp,
      body: { sessionId: IDS.plan, exerciseId: IDS.exercise, setNumber: 1, weight: 60, unit: "kg", reps: 8 },
    });
    expect(response.status).toBe(200);
    expect(logSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sessionId: IDS.session, exerciseId: IDS.exercise }));
  });

  it("POST returns 400 for a missing weight", async () => {
    const response = await call(sessPOST, "/api/v1/sessions/x", {
      method: "POST",
      params: sp,
      body: { exerciseId: IDS.exercise, setNumber: 1, unit: "kg", reps: 8 },
    });
    expect(response.status).toBe(400);
    expect(logSet).not.toHaveBeenCalled();
  });

  it("PATCH completes the session, passing the URL id and notes", async () => {
    vi.mocked(completeSession).mockResolvedValue({ session: makeSession({ completed_at: "2026-12-20T13:00:00.000Z" }), newBadges: [] });
    const response = await call(sessPATCH, "/api/v1/sessions/x", {
      method: "PATCH",
      params: sp,
      body: { sessionId: IDS.plan, notes: "done" },
    });
    expect(response.status).toBe(200);
    expect(completeSession).toHaveBeenCalledWith(expect.anything(), IDS.session, "done");
  });

  it("PATCH returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(sessPATCH, "/api/v1/sessions/x", { method: "PATCH", params: sp, body: { notes: "done" } });
    expect(response.status).toBe(403);
    expect(completeSession).not.toHaveBeenCalled();
  });
});

describe("session-logs/:logId (trainer only)", () => {
  it("DELETE removes the set by the URL id", async () => {
    vi.mocked(deleteLog).mockResolvedValue(undefined);
    const response = await call(logDELETE, "/api/v1/session-logs/x", { method: "DELETE", params: { logId: IDS.log } });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: null });
    expect(deleteLog).toHaveBeenCalledWith(expect.anything(), IDS.log);
  });

  it("DELETE returns 403 for a trainee, 400 for a bad id, 401 signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    expect((await call(logDELETE, "/api/v1/session-logs/x", { method: "DELETE", params: { logId: IDS.log } })).status).toBe(403);
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
    expect((await call(logDELETE, "/api/v1/session-logs/x", { method: "DELETE", params: { logId: "nope" } })).status).toBe(400);
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    expect((await call(logDELETE, "/api/v1/session-logs/x", { method: "DELETE", params: { logId: IDS.log } })).status).toBe(401);
    expect(deleteLog).not.toHaveBeenCalled();
  });
});
