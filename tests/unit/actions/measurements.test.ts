/** Unit tests for src/actions/measurements.ts. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeMeasurement } from "../../helpers/fixtures";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  requireActor: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/measurements", () => ({ addMeasurement: vi.fn(), deleteMeasurement: vi.fn() }));

import { requireActor } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import * as measurements from "@/lib/services/measurements";
import { addMeasurementAction, deleteMeasurementAction } from "@/actions/measurements";

beforeEach(() => {
  vi.mocked(requireActor).mockResolvedValue(makeActor());
});

describe("addMeasurementAction", () => {
  const input = { traineeId: IDS.trainee, unitSystem: "metric" as const, weight: 80 };

  it("validates and forwards to the service, revalidating both homes", async () => {
    const payload = { measurement: makeMeasurement(), newBadges: [] };
    vi.mocked(measurements.addMeasurement).mockResolvedValue(payload);

    const result = await addMeasurementAction(input);

    expect(result).toEqual({ ok: true, data: payload });
    expect(measurements.addMeasurement).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ traineeId: IDS.trainee, unitSystem: "metric", weight: 80 }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/trainer", "layout");
    expect(revalidatePath).toHaveBeenCalledWith("/trainee", "layout");
  });

  it("rejects input with no measurement value (fieldErrors), no service call", async () => {
    const result = await addMeasurementAction({ traineeId: IDS.trainee, unitSystem: "metric" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("weight");
    expect(measurements.addMeasurement).not.toHaveBeenCalled();
  });

  it("refuses a trainee before the service runs", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const result = await addMeasurementAction(input);
    expect(result.ok).toBe(false);
    expect(measurements.addMeasurement).not.toHaveBeenCalled();
  });

  it("surfaces a service AppError", async () => {
    vi.mocked(measurements.addMeasurement).mockRejectedValue(new AppError(403, "You are not allowed to do that."));
    const result = await addMeasurementAction(input);
    expect(result).toEqual({ ok: false, error: "You are not allowed to do that.", fieldErrors: undefined });
  });
});

describe("deleteMeasurementAction", () => {
  it("passes the measurement id through to the service", async () => {
    vi.mocked(measurements.deleteMeasurement).mockResolvedValue(undefined);

    const result = await deleteMeasurementAction({ measurementId: IDS.measurement });

    expect(result).toEqual({ ok: true, data: undefined });
    expect(measurements.deleteMeasurement).toHaveBeenCalledWith(expect.anything(), IDS.measurement);
  });

  it("rejects a non-uuid id with fieldErrors", async () => {
    const result = await deleteMeasurementAction({ measurementId: "nope" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("measurementId");
    expect(measurements.deleteMeasurement).not.toHaveBeenCalled();
  });
});
