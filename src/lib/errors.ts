/**
 * One error type for the whole server side, plus helpers that turn any
 * thrown value into a safe message. Raw database errors never reach the user.
 */
import { ZodError } from "zod";
import type { ActionResult } from "./types";

export class AppError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 500 | 502 | 503,
    message: string,
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const unauthorized = () => new AppError(401, "Please sign in.");
export const forbidden = (message = "You are not allowed to do that.") => new AppError(403, message);
export const notFound = (what = "That item") => new AppError(404, `${what} was not found.`);

interface PostgrestLikeError {
  code?: string;
  message?: string;
}

/** Turns a Supabase/Postgres error into an AppError with a friendly message. */
export function fromDbError(error: PostgrestLikeError, fallback = "Something went wrong. Please try again."): AppError {
  switch (error.code) {
    case "42501": // RLS or privilege
      return forbidden();
    case "23505":
      return new AppError(409, "That already exists.");
    case "23503":
      return new AppError(409, "That item is still in use, so it cannot be removed.");
    case "23514":
    case "22P02":
    case "22003":
      return new AppError(400, "One of the values is not valid.");
    case "PGRST116": // .single() found no row (missing, or hidden by RLS)
      return notFound();
    default:
      console.error("[db]", error.code, error.message);
      return new AppError(500, fallback);
  }
}

function flattenZod(error: ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    return new AppError(400, "Please check the highlighted fields.", flattenZod(error));
  }
  console.error("[unexpected]", error);
  return new AppError(500, "Something went wrong. Please try again.");
}

/** For server actions: never throws, always returns { ok: false, error }. */
export function actionError(error: unknown): ActionResult<never> {
  // Next.js uses thrown errors for redirect() and notFound(). Let them pass.
  if (isNextControlFlow(error)) throw error;
  const appError = toAppError(error);
  return { ok: false, error: appError.message, fieldErrors: appError.fieldErrors };
}

function isNextControlFlow(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR"));
}
