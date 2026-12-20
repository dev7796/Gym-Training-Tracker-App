/** Unit tests for src/actions/exercises.ts. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeExercise } from "../../helpers/fixtures";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  requireActor: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/exercises", () => ({
  createExercise: vi.fn(),
  updateExercise: vi.fn(),
  deleteExercise: vi.fn(),
}));

import { requireActor } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import * as exercises from "@/lib/services/exercises";
import { createExerciseAction, deleteExerciseAction, updateExerciseAction } from "@/actions/exercises";

beforeEach(() => {
  vi.mocked(requireActor).mockResolvedValue(makeActor());
});

describe("createExerciseAction", () => {
  it("validates and forwards the parsed exercise, revalidating /trainer", async () => {
    const exercise = makeExercise();
    vi.mocked(exercises.createExercise).mockResolvedValue(exercise);

    const result = await createExerciseAction({ name: "Push Up", category: "chest" });

    expect(result).toEqual({ ok: true, data: exercise });
    expect(exercises.createExercise).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: "Push Up", category: "chest", targetMuscles: [], formCues: [] }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/trainer", "layout");
  });

  it("rejects an invalid category with fieldErrors, no service call", async () => {
    const result = await createExerciseAction({ name: "Push Up", category: "nonsense" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("category");
    expect(exercises.createExercise).not.toHaveBeenCalled();
  });

  it("refuses a trainee before the service runs", async () => {
    vi.mocked(requireActor).mockResolvedValue(makeActor({ role: "trainee" }));
    const result = await createExerciseAction({ name: "Push Up", category: "chest" });
    expect(result.ok).toBe(false);
    expect(exercises.createExercise).not.toHaveBeenCalled();
  });

  it("surfaces a service AppError", async () => {
    vi.mocked(exercises.createExercise).mockRejectedValue(new AppError(409, "That already exists."));
    const result = await createExerciseAction({ name: "Push Up", category: "chest" });
    expect(result).toEqual({ ok: false, error: "That already exists.", fieldErrors: undefined });
  });
});

describe("updateExerciseAction", () => {
  it("splits id from the rest and forwards both", async () => {
    const exercise = makeExercise({ name: "Incline Press" });
    vi.mocked(exercises.updateExercise).mockResolvedValue(exercise);

    const result = await updateExerciseAction({ id: IDS.exercise, name: "Incline Press", category: "chest" });

    expect(result).toEqual({ ok: true, data: exercise });
    expect(exercises.updateExercise).toHaveBeenCalledWith(
      expect.anything(),
      IDS.exercise,
      expect.objectContaining({ name: "Incline Press", category: "chest" }),
    );
    const [, , rest] = vi.mocked(exercises.updateExercise).mock.calls[0];
    expect(rest).not.toHaveProperty("id");
  });

  it("rejects a bad id", async () => {
    const result = await updateExerciseAction({ id: "x", name: "A name", category: "chest" });
    expect(result.ok).toBe(false);
    expect(exercises.updateExercise).not.toHaveBeenCalled();
  });
});

describe("deleteExerciseAction", () => {
  it("forwards the id", async () => {
    vi.mocked(exercises.deleteExercise).mockResolvedValue(undefined);
    const result = await deleteExerciseAction({ id: IDS.exercise });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(exercises.deleteExercise).toHaveBeenCalledWith(expect.anything(), IDS.exercise);
  });

  it("rejects a bad id", async () => {
    const result = await deleteExerciseAction({ id: "x" });
    expect(result.ok).toBe(false);
    expect(exercises.deleteExercise).not.toHaveBeenCalled();
  });
});
