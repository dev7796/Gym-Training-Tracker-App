/**
 * Cloudflare Turnstile check (server side).
 *
 * FAILS CLOSED: with no TURNSTILE_SECRET_KEY the check refuses every
 * request. For local development use Cloudflare's always-pass test keys
 * (they are in .env.example), so there is no "skip CAPTCHA" switch to
 * forget about in production.
 */
import "server-only";
import { AppError } from "./errors";
import { serverEnv } from "./env.server";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyCaptcha(token: string | undefined, ip?: string): Promise<void> {
  const secret = serverEnv.turnstileSecretKey;
  if (!secret) {
    console.error("[captcha] TURNSTILE_SECRET_KEY is not set. Refusing the request.");
    throw new AppError(503, "The security check is not set up yet. Please try again later.");
  }
  if (!token) throw new AppError(400, "Please complete the security check.");

  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "unknown") body.set("remoteip", ip);

  let success = false;
  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const result = (await response.json()) as { success?: boolean };
    success = result.success === true;
  } catch (error) {
    console.error("[captcha] verification request failed", error);
    throw new AppError(503, "The security check could not be reached. Please try again.");
  }

  if (!success) throw new AppError(400, "The security check failed. Please try again.");
}
