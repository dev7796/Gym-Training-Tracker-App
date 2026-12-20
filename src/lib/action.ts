/**
 * One wrapper for every server action.
 *
 *   1. Requires a signed-in user (and the trainer role when asked)
 *   2. Rate limits writes per user
 *   3. Validates the input with Zod
 *   4. Runs the handler, refreshes the pages that changed
 *   5. Returns { ok: true, data } or { ok: false, error } and never throws
 *
 * Server actions are public HTTP endpoints, so each one is treated as
 * untrusted input even though only our own UI calls them.
 */
import "server-only";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { assertTrainer, requireActor, type Actor } from "./auth";
import { actionError } from "./errors";
import { enforceRateLimit } from "./rate-limit";
import type { ActionResult } from "./types";

interface ActionOptions {
  /** Refuse anyone who is not a trainer. Set on EVERY trainer mutation. */
  trainerOnly?: boolean;
  /** Paths whose cached data should be refreshed after success. */
  revalidate?: readonly string[];
}

export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  handler: (actor: Actor, data: z.output<S>) => Promise<T>,
  options: ActionOptions = {},
): Promise<ActionResult<T>> {
  try {
    const actor = await requireActor();
    if (options.trainerOnly) assertTrainer(actor);
    await enforceRateLimit("mutation", actor.userId);

    const data = schema.parse(input);
    const result = await handler(actor, data);

    for (const path of options.revalidate ?? []) revalidatePath(path, "layout");
    return { ok: true, data: result };
  } catch (error) {
    return actionError(error);
  }
}
