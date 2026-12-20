"use server";

/** Workout plan actions. Trainer only. */
import { z } from "zod";
import { runAction } from "@/lib/action";
import * as plans from "@/lib/services/plans";
import type { ActionResult, WorkoutDay, WorkoutExercise, WorkoutPlan } from "@/lib/types";
import {
  dayCreateSchema,
  dayUpdateSchema,
  idSchema,
  planCreateSchema,
  planUpdateSchema,
  saveGeneratedPlanSchema,
  workoutExerciseCreateSchema,
  workoutExerciseUpdateSchema,
} from "@/lib/validation";

const OPTIONS = { trainerOnly: true, revalidate: ["/trainer", "/trainee"] } as const;
const planIdSchema = z.object({ planId: idSchema });

export async function createPlanAction(input: unknown): Promise<ActionResult<WorkoutPlan>> {
  return runAction(planCreateSchema, input, plans.createPlan, OPTIONS);
}

export async function updatePlanAction(input: unknown): Promise<ActionResult<WorkoutPlan>> {
  return runAction(planUpdateSchema, input, plans.updatePlan, OPTIONS);
}

export async function deletePlanAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(planIdSchema, input, (actor, data) => plans.deletePlan(actor, data.planId), OPTIONS);
}

/** "Share to Trainee": draft -> published. The trainee is notified. */
export async function publishPlanAction(input: unknown): Promise<ActionResult<WorkoutPlan>> {
  return runAction(planIdSchema, input, (actor, data) => plans.publishPlan(actor, data.planId), OPTIONS);
}

/** Published -> draft. The trainee stops seeing the plan. */
export async function unpublishPlanAction(input: unknown): Promise<ActionResult<WorkoutPlan>> {
  return runAction(planIdSchema, input, (actor, data) => plans.unpublishPlan(actor, data.planId), OPTIONS);
}

export async function addDayAction(input: unknown): Promise<ActionResult<WorkoutDay>> {
  return runAction(dayCreateSchema, input, plans.addDay, OPTIONS);
}

export async function updateDayAction(input: unknown): Promise<ActionResult<WorkoutDay>> {
  return runAction(dayUpdateSchema, input, plans.updateDay, OPTIONS);
}

export async function deleteDayAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(z.object({ dayId: idSchema }), input, (actor, data) => plans.deleteDay(actor, data.dayId), OPTIONS);
}

export async function addWorkoutExerciseAction(input: unknown): Promise<ActionResult<WorkoutExercise>> {
  return runAction(workoutExerciseCreateSchema, input, plans.addWorkoutExercise, OPTIONS);
}

export async function updateWorkoutExerciseAction(input: unknown): Promise<ActionResult<WorkoutExercise>> {
  return runAction(workoutExerciseUpdateSchema, input, plans.updateWorkoutExercise, OPTIONS);
}

export async function removeWorkoutExerciseAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(z.object({ id: idSchema }), input, (actor, data) => plans.removeWorkoutExercise(actor, data.id), OPTIONS);
}

/** Saves an AI draft (after the trainer's edits) as a new DRAFT plan. */
export async function saveGeneratedPlanAction(input: unknown): Promise<ActionResult<WorkoutPlan>> {
  return runAction(saveGeneratedPlanSchema, input, plans.saveGeneratedPlan, OPTIONS);
}
