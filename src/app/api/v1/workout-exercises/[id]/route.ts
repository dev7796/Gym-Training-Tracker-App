/**
 * PATCH  /api/v1/workout-exercises/:id   trainer: change sets, reps, rest, notes, order
 * DELETE /api/v1/workout-exercises/:id   trainer: take it out of the day
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { removeWorkoutExercise, updateWorkoutExercise } from "@/lib/services/plans";
import { idSchema, workoutExerciseUpdateSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const PATCH = apiRoute<{ id: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return updateWorkoutExercise(actor, workoutExerciseUpdateSchema.parse({ ...body, id: params.id }));
  },
  { auth: "trainer" },
);

export const DELETE = apiRoute<{ id: string }>(
  async ({ actor, params }) => {
    await removeWorkoutExercise(actor, idSchema.parse(params.id));
  },
  { auth: "trainer" },
);
