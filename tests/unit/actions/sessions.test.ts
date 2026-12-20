/** Unit tests for src/actions/sessions.ts. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeLog, makeSession } from "../../helpers/fixtures";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  requireActor: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/sessions", () => ({
  startSession: vi.fn(),
  logSet: vi.fn(),
  deleteLog: vi.fn(),
  completeSession: vi.fn(),
}));

import { requireActor } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import * as sessions from "@/lib/services/sessions";
import { completeSessionAction, deleteLogAction, logSetAction, startSessionAction } from "@/actions/sessions";

beforeEach(() => {
  vi.mocked(requireActor).mockResolvedValue(makeActor());
});

describe("startSessionAction", () => {
  it("validates and forwards, revalidating both homes", async () => {
    const session = makeSession();
    vi.mocked(sessions.startSession).mockResolvedValue(session);

    const result = await startSessionAction({ traineeId: IDS.trainee, dayId: IDS.day });

    expect(result).toEqual({ ok: true, data: session });
    expect(sessions.startSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ traineeId: IDS.trainee, dayId: IDS.day }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/trainer", "layout");
    expect(revalidatePath).toHaveBeenCalledWith("/trainee", "layout");
  });

  it("rejects a bad trainee id (fieldErrors), no service call", async () => {
    const result = await startSessionAction({ traineeId: "x" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("traineeId");
    expect(sessions.startSession).not.toHaveBeenCalled();
  });

  it("refuses a trainee before the service runs", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const result = await startSessionAction({ traineeId: IDS.trainee });
    expect(result.ok).toBe(false);
    expect(sessions.startSession).not.toHaveBeenCalled();
  });

  it("surfaces a service AppError", async () => {
    vi.mocked(sessions.startSession).mockRejectedValue(new AppError(404, "That item was not found."));
    const result = await startSessionAction({ traineeId: IDS.trainee });
    expect(result).toEqual({ ok: false, error: "That item was not found.", fieldErrors: undefined });
  });
});

describe("logSetAction", () => {
  it("forwards the parsed set", async () => {
    const payload = { log: makeLog(), newBadges: [] };
    vi.mocked(sessions.logSet).mockResolvedValue(payload);

    const result = await logSetAction({
      sessionId: IDS.session,
      exerciseId: IDS.exercise,
      setNumber: 1,
      weight: 60,
      unit: "kg",
      reps: 8,
    });

    expect(result).toEqual({ ok: true, data: payload });
    expect(sessions.logSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sessionId: IDS.session, exerciseId: IDS.exercise, setNumber: 1, weight: 60, unit: "kg", reps: 8 }),
    );
  });

  it("rejects a missing weight", async () => {
    const result = await logSetAction({ sessionId: IDS.session, exerciseId: IDS.exercise, setNumber: 1, unit: "kg", reps: 8 });
    expect(result.ok).toBe(false);
    expect(sessions.logSet).not.toHaveBeenCalled();
  });
});

describe("deleteLogAction", () => {
  it("passes the log id", async () => {
    vi.mocked(sessions.deleteLog).mockResolvedValue(undefined);
    const result = await deleteLogAction({ logId: IDS.log });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(sessions.deleteLog).toHaveBeenCalledWith(expect.anything(), IDS.log);
  });

  it("rejects a bad id", async () => {
    const result = await deleteLogAction({ logId: "x" });
    expect(result.ok).toBe(false);
    expect(sessions.deleteLog).not.toHaveBeenCalled();
  });
});

describe("completeSessionAction", () => {
  it("passes the session id and notes", async () => {
    const payload = { session: makeSession({ completed_at: "2026-12-20T13:00:00.000Z" }), newBadges: [] };
    vi.mocked(sessions.completeSession).mockResolvedValue(payload);

    const result = await completeSessionAction({ sessionId: IDS.session, notes: "done" });

    expect(result).toEqual({ ok: true, data: payload });
    expect(sessions.completeSession).toHaveBeenCalledWith(expect.anything(), IDS.session, "done");
  });

  it("rejects a bad session id", async () => {
    const result = await completeSessionAction({ sessionId: "x" });
    expect(result.ok).toBe(false);
    expect(sessions.completeSession).not.toHaveBeenCalled();
  });
});
