/**
 * GET    /api/v1/plans/:planId   full plan with days and exercises
 *                                (trainer: own plans. trainee: published only, via RLS)
 * PATCH  /api/v1/plans/:planId   trainer: rename / edit notes
 * DELETE /api/v1/plans/:planId   trainer: delete
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { deletePlan, getPlan, updatePlan } from "@/lib/services/plans";
import { idSchema, planUpdateSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ planId: string }>(async ({ actor, params }) =>
  getPlan(actor, idSchema.parse(params.planId)),
);

export const PATCH = apiRoute<{ planId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return updatePlan(actor, planUpdateSchema.parse({ ...body, planId: params.planId }));
  },
  { auth: "trainer" },
);

export const DELETE = apiRoute<{ planId: string }>(
  async ({ actor, params }) => {
    await deletePlan(actor, idSchema.parse(params.planId));
  },
  { auth: "trainer" },
);
