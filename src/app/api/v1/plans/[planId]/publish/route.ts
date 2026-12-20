/**
 * POST   /api/v1/plans/:planId/publish   "Share to Trainee": draft -> published
 * DELETE /api/v1/plans/:planId/publish   back to draft
 * Trainer only.
 */
import { apiRoute, preflight } from "@/lib/http";
import { publishPlan, unpublishPlan } from "@/lib/services/plans";
import { idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const POST = apiRoute<{ planId: string }>(
  async ({ actor, params }) => publishPlan(actor, idSchema.parse(params.planId)),
  { auth: "trainer" },
);

export const DELETE = apiRoute<{ planId: string }>(
  async ({ actor, params }) => unpublishPlan(actor, idSchema.parse(params.planId)),
  { auth: "trainer" },
);
