/**
 * Rate limiting.
 *
 * With UPSTASH_REDIS_REST_URL / _TOKEN set, limits are shared across every
 * server instance (use this in production). Without them, a small in-memory
 * limiter is used: fine for local development, but each serverless instance
 * then counts on its own, so it is not a real limit in production.
 */
import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { AppError } from "./errors";
import { serverEnv } from "./env.server";

/** name -> [max requests, window in seconds] */
export const LIMITS = {
  /** Sign-up, log-in, password reset. Per IP address. */
  auth: [10, 600],
  /** Public trainer directory search. Per IP address. */
  directory: [60, 60],
  /** AI plan generation, short burst. Per user. */
  ai: [5, 60],
  /** AI plan generation, daily cap. Per user. Protects the free Gemini quota. */
  aiDaily: [40, 86_400],
  /** Every other write. Per user. */
  mutation: [120, 60],
} as const satisfies Record<string, readonly [number, number]>;

export type LimitName = keyof typeof LIMITS;

export interface LimitResult {
  success: boolean;
  remaining: number;
  /** Unix ms when the window resets. */
  reset: number;
}

// ---- in-memory fallback (sliding window) -----------------------------------
const memory = new Map<string, number[]>();

export function memoryLimit(key: string, max: number, windowSeconds: number, now = Date.now()): LimitResult {
  const windowStart = now - windowSeconds * 1000;
  const hits = (memory.get(key) ?? []).filter((time) => time > windowStart);
  const success = hits.length < max;
  if (success) hits.push(now);
  memory.set(key, hits);

  // Keep the map from growing forever on a long-lived dev server.
  if (memory.size > 5000) {
    for (const [storedKey, times] of memory) {
      if (!times.some((time) => time > windowStart)) memory.delete(storedKey);
    }
  }
  return {
    success,
    remaining: Math.max(0, max - hits.length),
    reset: (hits[0] ?? now) + windowSeconds * 1000,
  };
}

export function resetMemoryLimits(): void {
  memory.clear();
}

// ---- Upstash -------------------------------------------------------------------
const limiters = new Map<LimitName, Ratelimit>();

function upstashLimiter(name: LimitName): Ratelimit | null {
  const url = serverEnv.upstashUrl;
  const token = serverEnv.upstashToken;
  if (!url || !token) return null;

  let limiter = limiters.get(name);
  if (!limiter) {
    const [max, windowSeconds] = LIMITS[name];
    limiter = new Ratelimit({
      redis: new Redis({ url, token }),
      limiter: Ratelimit.slidingWindow(max, `${windowSeconds} s`),
      prefix: `fitcoach:${name}`,
    });
    limiters.set(name, limiter);
  }
  return limiter;
}

export async function rateLimit(name: LimitName, key: string): Promise<LimitResult> {
  const limiter = upstashLimiter(name);
  if (limiter) {
    try {
      const { success, remaining, reset } = await limiter.limit(key);
      return { success, remaining, reset };
    } catch (error) {
      // Redis is down: fall back to the local counter rather than fail open.
      console.error("[rate-limit] Upstash error, using in-memory fallback", error);
    }
  }
  const [max, windowSeconds] = LIMITS[name];
  return memoryLimit(`${name}:${key}`, max, windowSeconds);
}

/** Throws a 429 AppError when the limit is hit. */
export async function enforceRateLimit(name: LimitName, key: string): Promise<void> {
  const result = await rateLimit(name, key);
  if (!result.success) {
    const seconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
    throw new AppError(429, `Too many requests. Try again in ${seconds} seconds.`);
  }
}

/** Best-effort client IP. Vercel sets x-forwarded-for; the first entry is the client. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return headers.get("x-real-ip") ?? "unknown";
}
