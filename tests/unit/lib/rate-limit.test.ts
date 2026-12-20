// Covers src/lib/rate-limit.ts beyond lib.test.ts: the Upstash path and its caching,
// the fall-back to the in-memory limiter when Redis throws, enforceRateLimit's 429,
// and the memory-map cleanup once it passes 5000 keys.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const up = vi.hoisted(() => ({
  url: undefined as string | undefined,
  token: undefined as string | undefined,
  limit: vi.fn(),
  redisCtor: vi.fn(),
  rlCtor: vi.fn(),
}));

vi.mock("@/lib/env.server", () => ({
  serverEnv: {
    get upstashUrl() {
      return up.url;
    },
    get upstashToken() {
      return up.token;
    },
  },
}));
vi.mock("@upstash/redis", () => ({
  Redis: vi.fn(function (this: Record<string, unknown>, opts: unknown) {
    up.redisCtor(opts);
    this.opts = opts;
  }),
}));
vi.mock("@upstash/ratelimit", () => {
  const Ratelimit = vi.fn(function (this: Record<string, unknown>, opts: unknown) {
    up.rlCtor(opts);
    this.limit = up.limit;
  }) as unknown as { new (o: unknown): unknown; slidingWindow: ReturnType<typeof vi.fn> };
  Ratelimit.slidingWindow = vi.fn((max: number, win: string) => ({ max, win }));
  return { Ratelimit };
});

import { enforceRateLimit, memoryLimit, rateLimit, resetMemoryLimits } from "@/lib/rate-limit";
import { Ratelimit } from "@upstash/ratelimit";

beforeEach(() => {
  up.url = undefined;
  up.token = undefined;
  up.limit.mockReset();
  up.redisCtor.mockReset();
  up.rlCtor.mockReset();
  (Ratelimit as unknown as { mockClear: () => void }).mockClear();
  resetMemoryLimits();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("rateLimit via Upstash", () => {
  it("builds a limiter once per name and returns its verdict", async () => {
    up.url = "https://redis.example";
    up.token = "redis-token";
    up.limit.mockResolvedValue({ success: true, remaining: 4, reset: 123 });

    const first = await rateLimit("ai", "user-1");
    const second = await rateLimit("ai", "user-2");

    expect(first).toEqual({ success: true, remaining: 4, reset: 123 });
    expect(second.success).toBe(true);
    // Constructed once (cached), used twice.
    expect(Ratelimit).toHaveBeenCalledTimes(1);
    expect(up.limit).toHaveBeenCalledTimes(2);
    expect(up.redisCtor).toHaveBeenCalledWith({ url: "https://redis.example", token: "redis-token" });
  });

  it("falls back to the in-memory limiter when Redis throws", async () => {
    up.url = "https://redis.example";
    up.token = "redis-token";
    up.limit.mockRejectedValue(new Error("redis down"));

    const result = await rateLimit("auth", "1.2.3.4");
    expect(result.success).toBe(true); // first memory hit always allowed
    expect(console.error).toHaveBeenCalled();
  });

  it("uses the in-memory limiter when Upstash is not configured", async () => {
    const result = await rateLimit("directory", "1.2.3.4");
    expect(result.success).toBe(true);
    expect(Ratelimit).not.toHaveBeenCalled();
  });
});

describe("enforceRateLimit", () => {
  it("passes while under the limit and throws a 429 once it is hit", async () => {
    for (let i = 0; i < 5; i += 1) await enforceRateLimit("ai", "u");
    await expect(enforceRateLimit("ai", "u")).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining("seconds"),
    });
  });
});

describe("memoryLimit cleanup", () => {
  it("evicts stale keys once the map passes 5000 entries", async () => {
    for (let i = 0; i < 5000; i += 1) memoryLimit(`old-${i}`, 10, 60, 0);
    // A fresh key far in the future trips the >5000 cleanup: the 5000 stale
    // keys are evicted, the fresh one is kept.
    const result = memoryLimit("fresh", 10, 60, 10_000_000);
    expect(result.success).toBe(true);

    // The stale keys are gone: a new call for one of them starts clean.
    expect(memoryLimit("old-0", 1, 60, 10_000_000).remaining).toBe(0);
  });

  it("uses `now` for the reset when a zero-max limit records no hit", () => {
    const result = memoryLimit("blocked", 0, 60, 1_000);
    expect(result.success).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.reset).toBe(1_000 + 60_000); // (hits[0] ?? now) falls back to now
  });
});
