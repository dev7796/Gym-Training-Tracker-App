/**
 * SERVER-ONLY settings and secrets.
 * `import "server-only"` makes the build fail if a client component ever
 * imports this file, so these keys cannot leak into the browser bundle.
 */
import "server-only";

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function required(name: string): string {
  const value = optional(name);
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const serverEnv = {
  /** Bypasses RLS. Used only for: trainer email lookup and the cron job. */
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get geminiApiKey() {
    return required("GEMINI_API_KEY");
  },
  get geminiModel() {
    return optional("GEMINI_MODEL") ?? "gemini-2.5-flash";
  },
  /** Optional. Send Gemini calls to another address (a gateway, or the local test stack). */
  get geminiBaseUrl() {
    return optional("GEMINI_BASE_URL");
  },

  get resendApiKey() {
    return optional("RESEND_API_KEY");
  },
  get emailFrom() {
    return optional("EMAIL_FROM") ?? "FitCoach <onboarding@resend.dev>";
  },

  get turnstileSecretKey() {
    return optional("TURNSTILE_SECRET_KEY");
  },
  /**
   * Who checks the CAPTCHA on sign-up and log-in:
   *   "app"      - this server calls Cloudflare (default)
   *   "supabase" - the token is passed to Supabase Auth, which checks it.
   *                Turn on CAPTCHA protection in the Supabase dashboard first.
   */
  get captchaMode(): "app" | "supabase" {
    return optional("CAPTCHA_MODE") === "supabase" ? "supabase" : "app";
  },

  get upstashUrl() {
    return optional("UPSTASH_REDIS_REST_URL");
  },
  get upstashToken() {
    return optional("UPSTASH_REDIS_REST_TOKEN");
  },

  /** Vercel Cron sends this as "Authorization: Bearer <secret>". */
  get cronSecret() {
    return optional("CRON_SECRET");
  },

  /** Extra origins allowed to call /api (a Capacitor shell, for example). Comma separated. */
  get allowedOrigins(): string[] {
    return (optional("ALLOWED_ORIGINS") ?? "")
      .split(",")
      .map((origin) => origin.trim().replace(/\/$/, ""))
      .filter(Boolean);
  },
} as const;
