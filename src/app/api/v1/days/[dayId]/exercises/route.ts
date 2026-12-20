/** POST /api/v1/days/:dayId/exercises  { exerciseId, targetSets?, targetReps?, restSeconds?, notes? } — trainer only. */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { addWorkoutExercise } from "@/lib/services/plans";
import { workoutExerciseCreateSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const POST = apiRoute<{ dayId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return addWorkoutExercise(actor, workoutExerciseCreateSchema.parse({ ...body, dayId: params.dayId }));
  },
  { auth: "trainer" },
);
