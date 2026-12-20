"use server";

/** Live session actions. Trainer only. */
import { z } from "zod";
import { runAction } from "@/lib/action";
import * as sessions from "@/lib/services/sessions";
import type { ActionResult, WorkoutSession } from "@/lib/types";
import { idSchema, logSetSchema, sessionCompleteSchema, sessionStartSchema } from "@/lib/validation";

const OPTIONS = { trainerOnly: true, revalidate: ["/trainer", "/trainee"] } as const;

export async function startSessionAction(input: unknown): Promise<ActionResult<WorkoutSession>> {
  return runAction(sessionStartSchema, input, sessions.startSession, OPTIONS);
}

/** Logs one set. Returns a PR badge in newBadges when the lift beat the previous best. */
export async function logSetAction(input: unknown): Promise<ActionResult<sessions.LogResult>> {
  return runAction(logSetSchema, input, sessions.logSet, OPTIONS);
}

export async function deleteLogAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(z.object({ logId: idSchema }), input, (actor, data) => sessions.deleteLog(actor, data.logId), OPTIONS);
}

/** Finishes the session. Returns a streak badge in newBadges when one was reached. */
export async function completeSessionAction(input: unknown): Promise<ActionResult<sessions.CompleteResult>> {
  return runAction(
    sessionCompleteSchema,
    input,
    (actor, data) => sessions.completeSession(actor, data.sessionId, data.notes),
    OPTIONS,
  );
}
