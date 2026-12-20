// Covers src/lib/env.ts (public settings + assertPublicEnv) and src/lib/env.server.ts
// (required/optional getters, defaults, allowedOrigins parsing, captchaMode).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("publicEnv / assertPublicEnv", () => {
  async function loadEnv(overrides: Record<string, string | undefined>) {
    vi.resetModules();
    for (const [key, value] of Object.entries(overrides)) vi.stubEnv(key, value);
    return import("@/lib/env");
  }

  it("strips a trailing slash from the app URL and defaults it", async () => {
    const withSlash = await loadEnv({ NEXT_PUBLIC_APP_URL: "https://app.example.com/" });
    expect(withSlash.publicEnv.appUrl).toBe("https://app.example.com");

    vi.resetModules();
    const unset = await loadEnv({ NEXT_PUBLIC_APP_URL: undefined });
    expect(unset.publicEnv.appUrl).toBe("http://localhost:3000");
    expect(unset.publicEnv.appName).toBe("FitCoach");
  });

  it("passes assertPublicEnv when Supabase is configured", async () => {
    const env = await loadEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" });
    expect(() => env.assertPublicEnv()).not.toThrow();
  });

  it("throws from assertPublicEnv when Supabase is not configured", async () => {
    const env = await loadEnv({ NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "" });
    expect(() => env.assertPublicEnv()).toThrow(/Supabase is not configured/);
  });
});

describe("serverEnv", () => {
  let serverEnv: typeof import("@/lib/env.server").serverEnv;
  beforeEach(async () => {
    vi.resetModules();
    ({ serverEnv } = await import("@/lib/env.server"));
  });

  it("returns a required secret and throws with a helpful message when it is missing", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");
    expect(serverEnv.supabaseServiceRoleKey).toBe("svc-key");

    vi.stubEnv("GEMINI_API_KEY", undefined);
    expect(() => serverEnv.geminiApiKey).toThrow(/Missing environment variable GEMINI_API_KEY/);
  });

  it("trims blank values down to 'missing' for required and optional getters", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "   ");
    expect(() => serverEnv.supabaseServiceRoleKey).toThrow();
    vi.stubEnv("RESEND_API_KEY", "   ");
    expect(serverEnv.resendApiKey).toBeUndefined();
  });

  it("falls back to defaults for the model, email from, and captcha mode", () => {
    vi.stubEnv("GEMINI_MODEL", undefined);
    vi.stubEnv("EMAIL_FROM", undefined);
    vi.stubEnv("CAPTCHA_MODE", undefined);
    expect(serverEnv.geminiModel).toBe("gemini-2.5-flash");
    expect(serverEnv.emailFrom).toBe("FitCoach <onboarding@resend.dev>");
    expect(serverEnv.captchaMode).toBe("app");
  });

  it("honours overrides for the model, email from, and supabase captcha mode", () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-pro");
    vi.stubEnv("EMAIL_FROM", "Coach <c@x.io>");
    vi.stubEnv("CAPTCHA_MODE", "supabase");
    expect(serverEnv.geminiModel).toBe("gemini-pro");
    expect(serverEnv.emailFrom).toBe("Coach <c@x.io>");
    expect(serverEnv.captchaMode).toBe("supabase");
  });

  it("reads the optional secrets, base URL and cron secret when present", () => {
    vi.stubEnv("GEMINI_BASE_URL", "https://gw.example");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "ts");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "rtok");
    vi.stubEnv("CRON_SECRET", "cron");
    expect(serverEnv.geminiBaseUrl).toBe("https://gw.example");
    expect(serverEnv.turnstileSecretKey).toBe("ts");
    expect(serverEnv.upstashUrl).toBe("https://redis");
    expect(serverEnv.upstashToken).toBe("rtok");
    expect(serverEnv.cronSecret).toBe("cron");
  });

  it("parses, trims and de-slashes ALLOWED_ORIGINS, dropping blanks", () => {
    vi.stubEnv("ALLOWED_ORIGINS", " https://a.test/ , ,https://b.test ");
    expect(serverEnv.allowedOrigins).toEqual(["https://a.test", "https://b.test"]);

    vi.stubEnv("ALLOWED_ORIGINS", undefined);
    expect(serverEnv.allowedOrigins).toEqual([]);
  });
});
