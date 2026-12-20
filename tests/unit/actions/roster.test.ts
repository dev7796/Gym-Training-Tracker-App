/**
 * Unit tests for src/actions/roster.ts.
 * runAction is exercised through the real wrapper; @/lib/auth is spread so the
 * real assertTrainer runs, requireActor is mocked, and the roster service is a
 * stub we assert on.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeDetails, makeLink } from "../../helpers/fixtures";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  requireActor: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/roster", () => ({
  respondToLink: vi.fn(),
  saveTraineeDetails: vi.fn(),
  requestTrainer: vi.fn(),
  cancelTrainerRequest: vi.fn(),
}));

import { requireActor } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import * as roster from "@/lib/services/roster";
import {
  cancelTrainerRequestAction,
  requestTrainerAction,
  respondToLinkAction,
  saveTraineeDetailsAction,
} from "@/actions/roster";

beforeEach(() => {
  vi.mocked(requireActor).mockResolvedValue(makeActor());
});

describe("respondToLinkAction", () => {
  const input = { linkId: IDS.link, decision: "active" as const };

  it("validates and reaches the service, then revalidates both homes", async () => {
    const link = makeLink({ status: "active" });
    vi.mocked(roster.respondToLink).mockResolvedValue(link);

    const result = await respondToLinkAction(input);

    expect(result).toEqual({ ok: true, data: link });
    expect(roster.respondToLink).toHaveBeenCalledWith(expect.objectContaining({ profile: expect.any(Object) }), {
      linkId: IDS.link,
      decision: "active",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/trainer", "layout");
    expect(revalidatePath).toHaveBeenCalledWith("/trainee", "layout");
  });

  it("rejects invalid input with fieldErrors and never calls the service", async () => {
    const result = await respondToLinkAction({ linkId: "not-a-uuid", decision: "active" });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("linkId");
    expect(roster.respondToLink).not.toHaveBeenCalled();
  });

  it("refuses a trainee before the service runs", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));

    const result = await respondToLinkAction(input);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.error).toMatch(/trainer/i);
    expect(roster.respondToLink).not.toHaveBeenCalled();
  });

  it("surfaces a service AppError as { ok: false, error }", async () => {
    vi.mocked(roster.respondToLink).mockRejectedValue(new AppError(404, "That item was not found."));

    const result = await respondToLinkAction(input);

    expect(result).toEqual({ ok: false, error: "That item was not found.", fieldErrors: undefined });
  });
});

describe("saveTraineeDetailsAction", () => {
  it("passes the parsed baseline to the service", async () => {
    const details = makeDetails();
    vi.mocked(roster.saveTraineeDetails).mockResolvedValue(details);

    const result = await saveTraineeDetailsAction({ traineeId: IDS.trainee, unitSystem: "metric", height: 170 });

    expect(result).toEqual({ ok: true, data: details });
    expect(roster.saveTraineeDetails).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ traineeId: IDS.trainee, unitSystem: "metric", height: 170 }),
    );
  });

  it("refuses a trainee", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const result = await saveTraineeDetailsAction({ traineeId: IDS.trainee, unitSystem: "metric" });
    expect(result.ok).toBe(false);
    expect(roster.saveTraineeDetails).not.toHaveBeenCalled();
  });
});

describe("requestTrainerAction (trainee, not trainer-only)", () => {
  it("lets a trainee request a trainer by code", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const link = makeLink({ status: "pending" });
    vi.mocked(roster.requestTrainer).mockResolvedValue(link);

    const result = await requestTrainerAction({ code: "ABCD1234" });

    expect(result).toEqual({ ok: true, data: link });
    expect(roster.requestTrainer).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ code: "ABCD1234" }));
  });

  it("rejects input with neither trainerId nor code", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const result = await requestTrainerAction({});
    expect(result.ok).toBe(false);
    expect(roster.requestTrainer).not.toHaveBeenCalled();
  });
});

describe("cancelTrainerRequestAction", () => {
  it("calls the service with the actor and no input", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    vi.mocked(roster.cancelTrainerRequest).mockResolvedValue(undefined);

    const result = await cancelTrainerRequestAction();

    expect(result).toEqual({ ok: true, data: undefined });
    expect(roster.cancelTrainerRequest).toHaveBeenCalledTimes(1);
  });

  it("surfaces a service error", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    vi.mocked(roster.cancelTrainerRequest).mockRejectedValue(new AppError(409, "Nothing to cancel."));
    const result = await cancelTrainerRequestAction();
    expect(result).toEqual({ ok: false, error: "Nothing to cancel.", fieldErrors: undefined });
  });
});
