"use server";

/**
 * Sign-up, log-in, log-out and password reset.
 * These run before a session exists, so they are limited per IP address
 * and protected by the CAPTCHA.
 */
import { after } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { homeFor } from "@/lib/auth";
import { verifyCaptcha } from "@/lib/captcha";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/env.server";
import { actionError, AppError } from "@/lib/errors";
import { clientIp, enforceRateLimit } from "@/lib/rate-limit";
import { findTrainerByCode, isUsernameAvailable, searchTrainers } from "@/lib/services/roster";
import { alertTrainerOfSignup } from "@/lib/services/signup-alert";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult, PublicTrainer, UserRole } from "@/lib/types";
import {
  loginSchema,
  newPasswordSchema,
  passwordResetRequestSchema,
  signupSchema,
  trainerSearchSchema,
} from "@/lib/validation";

async function requestIp(): Promise<string> {
  return clientIp(await headers());
}

/**
 * Checks the CAPTCHA. In "supabase" mode the token is returned so it can
 * be handed to Supabase Auth, which verifies it itself.
 */
async function checkCaptcha(token: string | undefined, ip: string): Promise<string | undefined> {
  if (serverEnv.captchaMode === "supabase") {
    if (!token) throw new AppError(400, "Please complete the security check.");
    return token;
  }
  await verifyCaptcha(token, ip);
  return undefined;
}

export async function signUpAction(
  input: unknown,
): Promise<ActionResult<{ needsEmailConfirmation: boolean; redirectTo: string }>> {
  try {
    const ip = await requestIp();
    await enforceRateLimit("auth", `signup:${ip}`);
    const data = signupSchema.parse(input);
    const captchaToken = await checkCaptcha(data.captchaToken, ip);

    if (!(await isUsernameAvailable(data.username))) {
      throw new AppError(409, "Please check the highlighted fields.", {
        username: ["That username is taken."],
      });
    }

    // A trainee may name a trainer by invite code or username.
    let trainerId = data.role === "trainee" ? data.trainerId : undefined;
    if (data.role === "trainee" && !trainerId && data.trainerCode) {
      const trainer = await findTrainerByCode(data.trainerCode);
      if (!trainer) {
        throw new AppError(404, "Please check the highlighted fields.", {
          trainerCode: ["No trainer matches that code or username."],
        });
      }
      trainerId = trainer.id;
    }

    const supabase = await createClient();
    const { data: result, error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        emailRedirectTo: `${publicEnv.appUrl}/auth/confirm`,
        captchaToken,
        // Read by the handle_new_user() trigger, which validates every field.
        data: {
          role: data.role,
          full_name: data.fullName,
          username: data.username,
          ...(trainerId ? { trainer_id: trainerId } : {}),
        },
      },
    });
    if (error) {
      console.error("[auth] sign-up failed:", error.code ?? error.message);
      if (error.code === "weak_password") throw new AppError(400, "Please choose a stronger password.");
      if (error.code === "over_email_send_rate_limit") {
        throw new AppError(429, "Too many emails sent. Please wait a minute and try again.");
      }
      throw new AppError(400, "We could not create the account. Please try again.");
    }

    // For an email that already has an account, Supabase returns a decoy
    // user with no identities (so sign-up never reveals who is registered).
    const isNewUser = Boolean(result.user?.identities?.length);
    if (isNewUser && result.user && trainerId) {
      const traineeId = result.user.id;
      after(() => alertTrainerOfSignup(traineeId)); // email the trainer after the response is sent
    }

    return {
      ok: true,
      data: result.session
        ? { needsEmailConfirmation: false, redirectTo: homeFor(data.role) }
        : { needsEmailConfirmation: true, redirectTo: `/verify-email?email=${encodeURIComponent(data.email)}` },
    };
  } catch (error) {
    return actionError(error);
  }
}

export async function logInAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const ip = await requestIp();
    await enforceRateLimit("auth", `login:${ip}`);
    const data = loginSchema.parse(input);
    await enforceRateLimit("auth", `login:${data.email.toLowerCase()}`);
    const captchaToken = await checkCaptcha(data.captchaToken, ip);

    const supabase = await createClient();
    const { data: result, error } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
      options: { captchaToken },
    });
    if (error || !result.user) {
      if (error?.code === "email_not_confirmed") {
        throw new AppError(403, "Please verify your email first. Check your inbox for the link.");
      }
      // One message for "no such user" and "wrong password".
      throw new AppError(401, "Email or password is incorrect.");
    }

    const { data: profile } = await supabase.from("profiles").select("role").eq("id", result.user.id).maybeSingle();
    return { ok: true, data: { redirectTo: homeFor((profile?.role as UserRole | undefined) ?? "trainee") } };
  } catch (error) {
    return actionError(error);
  }
}

export async function logOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult> {
  try {
    const ip = await requestIp();
    await enforceRateLimit("auth", `reset:${ip}`);
    const data = passwordResetRequestSchema.parse(input);
    const captchaToken = await checkCaptcha(data.captchaToken, ip);

    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
      redirectTo: `${publicEnv.appUrl}/auth/confirm?next=/update-password`,
      captchaToken,
    });
    if (error) console.error("[auth] reset request failed:", error.code ?? error.message);
    // Always the same answer, so this cannot be used to find registered emails.
    return { ok: true, data: undefined };
  } catch (error) {
    return actionError(error);
  }
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const data = newPasswordSchema.parse(input);
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new AppError(401, "The reset link has expired. Please request a new one.");
    await enforceRateLimit("auth", `password:${user.id}`);

    const { error } = await supabase.auth.updateUser({ password: data.password });
    if (error) {
      throw new AppError(400, error.code === "same_password" ? "Choose a new password." : "Could not update the password.");
    }
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return { ok: true, data: { redirectTo: homeFor((profile?.role as UserRole | undefined) ?? "trainee") } };
  } catch (error) {
    return actionError(error);
  }
}

// ---- public trainer directory (used on the sign-up page) --------------------

export async function searchTrainersAction(input: unknown): Promise<ActionResult<PublicTrainer[]>> {
  try {
    await enforceRateLimit("directory", await requestIp());
    const { q } = trainerSearchSchema.parse(input);
    return { ok: true, data: await searchTrainers(q) };
  } catch (error) {
    return actionError(error);
  }
}

export async function checkTrainerCodeAction(
  input: unknown,
): Promise<ActionResult<Pick<PublicTrainer, "id" | "full_name" | "username"> | null>> {
  try {
    await enforceRateLimit("directory", await requestIp());
    const { q } = trainerSearchSchema.parse(input);
    return { ok: true, data: q ? await findTrainerByCode(q) : null };
  } catch (error) {
    return actionError(error);
  }
}
