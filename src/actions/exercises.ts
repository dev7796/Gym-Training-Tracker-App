"use server";

/** Custom exercise actions. Trainer only. The global library is read-only. */
import { z } from "zod";
import { runAction } from "@/lib/action";
import * as exercises from "@/lib/services/exercises";
import type { ActionResult, Exercise } from "@/lib/types";
import { exerciseSchema, exerciseUpdateSchema, idSchema } from "@/lib/validation";

const PATHS = ["/trainer"];

export async function createExerciseAction(input: unknown): Promise<ActionResult<Exercise>> {
  return runAction(exerciseSchema, input, exercises.createExercise, { trainerOnly: true, revalidate: PATHS });
}

export async function updateExerciseAction(input: unknown): Promise<ActionResult<Exercise>> {
  return runAction(
    exerciseUpdateSchema,
    input,
    (actor, { id, ...rest }) => exercises.updateExercise(actor, id, rest),
    { trainerOnly: true, revalidate: PATHS },
  );
}

export async function deleteExerciseAction(input: unknown): Promise<ActionResult<void>> {
  return runAction(z.object({ id: idSchema }), input, (actor, data) => exercises.deleteExercise(actor, data.id), {
    trainerOnly: true,
    revalidate: PATHS,
  });
}
