// Covers src/lib/action.ts runAction: success + per-path revalidate, trainerOnly and
// rate-limit refusals, Zod field errors, a handler AppError returned (not thrown), and a
// Next.js redirect re-thrown.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/auth", () => ({ requireActor: vi.fn(), assertTrainer: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { assertTrainer, requireActor } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { revalidatePath } from "next/cache";
import { AppError, forbidden } from "@/lib/errors";
import { runAction } from "@/lib/action";

const requireActorMock = vi.mocked(requireActor);
const assertTrainerMock = vi.mocked(assertTrainer);
const enforce = vi.mocked(enforceRateLimit);
const revalidate = vi.mocked(revalidatePath);

const actor = { userId: "user-1", profile: { role: "trainer" } } as never;
const schema = z.object({ name: z.string().min(1, "Enter a name.") });

beforeEach(() => {
  requireActorMock.mockResolvedValue(actor);
  assertTrainerMock.mockReset();
  enforce.mockReset();
  enforce.mockResolvedValue(undefined);
  revalidate.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("runAction", () => {
  it("runs the handler, rate-limits the write, and revalidates each path on success", async () => {
    const handler = vi.fn(async (_actor, data: { name: string }) => ({ saved: data.name }));
    const result = await runAction(schema, { name: "Ana" }, handler, { revalidate: ["/trainer", "/dashboard"] });

    expect(result).toEqual({ ok: true, data: { saved: "Ana" } });
    expect(enforce).toHaveBeenCalledWith("mutation", "user-1");
    expect(handler).toHaveBeenCalledWith(actor, { name: "Ana" });
    expect(revalidate).toHaveBeenCalledWith("/trainer", "layout");
    expect(revalidate).toHaveBeenCalledWith("/dashboard", "layout");
    expect(revalidate).toHaveBeenCalledTimes(2);
  });

  it("does not revalidate when no paths are given", async () => {
    await runAction(schema, { name: "Ana" }, async () => "ok");
    expect(revalidate).not.toHaveBeenCalled();
  });

  it("refuses a non-trainer when trainerOnly is set, before running the handler", async () => {
    assertTrainerMock.mockImplementation(() => {
      throw forbidden("Only trainers can do that.");
    });
    const handler = vi.fn();
    const result = await runAction(schema, { name: "Ana" }, handler, { trainerOnly: true });

    expect(result).toEqual({ ok: false, error: "Only trainers can do that.", fieldErrors: undefined });
    expect(handler).not.toHaveBeenCalled();
  });

  it("refuses when the rate limit is hit", async () => {
    enforce.mockRejectedValue(new AppError(429, "Too many requests."));
    const result = await runAction(schema, { name: "Ana" }, async () => "ok");
    expect(result).toEqual({ ok: false, error: "Too many requests.", fieldErrors: undefined });
  });

  it("returns per-field errors when the input fails validation", async () => {
    const handler = vi.fn();
    const result = await runAction(schema, { name: "" }, handler);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected failure");
    expect(result.fieldErrors).toEqual({ name: ["Enter a name."] });
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns a handler AppError as a failure result rather than throwing", async () => {
    const result = await runAction(schema, { name: "Ana" }, async () => {
      throw new AppError(404, "That item was not found.");
    });
    expect(result).toEqual({ ok: false, error: "That item was not found.", fieldErrors: undefined });
  });

  it("re-throws a Next.js redirect raised inside the handler", async () => {
    const redirectError = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" });
    await expect(
      runAction(schema, { name: "Ana" }, async () => {
        throw redirectError;
      }),
    ).rejects.toBe(redirectError);
    // The write still revalidated nothing because it never reached success.
    expect(revalidate).not.toHaveBeenCalled();
  });
});
