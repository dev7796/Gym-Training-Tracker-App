"use server";

/** Roster actions: approve trainees, edit their baseline, pick a trainer. */
import { runAction } from "@/lib/action";
import * as roster from "@/lib/services/roster";
import type { ActionResult, TraineeDetails, TrainerTraineeLink } from "@/lib/types";
import { linkDecisionSchema, requestTrainerSchema, traineeDetailsSchema } from "@/lib/validation";
import { z } from "zod";

const PATHS = ["/trainer", "/trainee"];

/** Trainer: approve ("active"), decline or archive a trainee. */
export async function respondToLinkAction(input: unknown): Promise<ActionResult<TrainerTraineeLink>> {
  return runAction(linkDecisionSchema, input, roster.respondToLink, { trainerOnly: true, revalidate: PATHS });
}

/** Trainer: height, goals, injury and equipment notes for one trainee. */
export async function saveTraineeDetailsAction(input: unknown): Promise<ActionResult<TraineeDetails>> {
  return runAction(traineeDetailsSchema, input, roster.saveTraineeDetails, { trainerOnly: true, revalidate: PATHS });
}

/** Trainee: ask a trainer to take you on (by directory id, invite code or username). */
export async function requestTrainerAction(input: unknown): Promise<ActionResult<TrainerTraineeLink>> {
  return runAction(requestTrainerSchema, input, roster.requestTrainer, { revalidate: PATHS });
}

/** Trainee: withdraw a pending or declined request. */
export async function cancelTrainerRequestAction(): Promise<ActionResult<void>> {
  return runAction(z.undefined(), undefined, (actor) => roster.cancelTrainerRequest(actor), { revalidate: PATHS });
}
