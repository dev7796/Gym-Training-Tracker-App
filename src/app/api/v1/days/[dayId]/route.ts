/**
 * PATCH  /api/v1/days/:dayId   trainer: rename a day, change its focus or notes
 * DELETE /api/v1/days/:dayId   trainer: remove the day and its exercises
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { deleteDay, updateDay } from "@/lib/services/plans";
import { dayUpdateSchema, idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const PATCH = apiRoute<{ dayId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return updateDay(actor, dayUpdateSchema.parse({ ...body, dayId: params.dayId }));
  },
  { auth: "trainer" },
);

export const DELETE = apiRoute<{ dayId: string }>(
  async ({ actor, params }) => {
    await deleteDay(actor, idSchema.parse(params.dayId));
  },
  { auth: "trainer" },
);
