/**
 * GET  /api/v1/trainees/:traineeId/plans   trainer: all plans. trainee: published plans only.
 * POST /api/v1/trainees/:traineeId/plans   trainer: create a draft.
 *        Body { title, notes? }  or, to save a whole generated plan at once,
 *        { title, notes?, source?, days: [...] }
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { createPlan, listPlans, listPublishedPlans, saveGeneratedPlan } from "@/lib/services/plans";
import { assertCanReadTrainee } from "@/lib/services/roster";
import { idSchema, planCreateSchema, saveGeneratedPlanSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ traineeId: string }>(async ({ actor, params }) => {
  const traineeId = idSchema.parse(params.traineeId);
  await assertCanReadTrainee(actor, traineeId);
  return actor.profile.role === "trainee" ? listPublishedPlans(actor, traineeId) : listPlans(actor, traineeId);
});

export const POST = apiRoute<{ traineeId: string }>(
  async ({ actor, params, request }) => {
    const body = { ...((await readJson(request)) as Record<string, unknown>), traineeId: params.traineeId };
    return Array.isArray((body as { days?: unknown }).days)
      ? saveGeneratedPlan(actor, saveGeneratedPlanSchema.parse(body))
      : createPlan(actor, planCreateSchema.parse(body));
  },
  { auth: "trainer" },
);
