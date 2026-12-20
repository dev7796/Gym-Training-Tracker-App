/**
 * PATCH  /api/v1/exercises/:id   trainer: edit one of their own custom exercises
 * DELETE /api/v1/exercises/:id   trainer: delete it (refused while a plan or log uses it)
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { deleteExercise, updateExercise } from "@/lib/services/exercises";
import { exerciseSchema, idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const PATCH = apiRoute<{ id: string }>(
  async ({ actor, params, request }) =>
    updateExercise(actor, idSchema.parse(params.id), exerciseSchema.parse(await readJson(request))),
  { auth: "trainer" },
);

export const DELETE = apiRoute<{ id: string }>(
  async ({ actor, params }) => {
    await deleteExercise(actor, idSchema.parse(params.id));
  },
  { auth: "trainer" },
);
