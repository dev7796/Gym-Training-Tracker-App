// Covers the APP_TIME_ZONE resolution in src/lib/format.ts (read at import time):
// an unknown zone name falls back to UTC instead of crashing.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("resolveTimeZone", () => {
  it("falls back to UTC when the configured zone is unknown", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_APP_TIME_ZONE", "Mars/Olympus_Mons");
    const { APP_TIME_ZONE } = await import("@/lib/format");
    expect(APP_TIME_ZONE).toBe("UTC");
  });

  it("uses a valid configured zone as given", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_APP_TIME_ZONE", "America/New_York");
    const { APP_TIME_ZONE } = await import("@/lib/format");
    expect(APP_TIME_ZONE).toBe("America/New_York");
  });
});
