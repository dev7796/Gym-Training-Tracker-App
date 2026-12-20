/**
 * GET  /api/v1/exercises?category=chest&q=press   the library the caller may see
 * POST /api/v1/exercises                          trainer: add a custom exercise
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { createExercise, listExercises } from "@/lib/services/exercises";
import { exerciseQuerySchema, exerciseSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute(async ({ actor, request }) => {
  const url = new URL(request.url);
  const filter = exerciseQuerySchema.parse({
    category: url.searchParams.get("category") ?? "",
    q: url.searchParams.get("q") ?? "",
  });
  return listExercises(actor, filter);
});

export const POST = apiRoute(
  async ({ actor, request }) => createExercise(actor, exerciseSchema.parse(await readJson(request))),
  { auth: "trainer" },
);
