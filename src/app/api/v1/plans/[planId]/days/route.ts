/** POST /api/v1/plans/:planId/days  { dayNumber, title, weekday?, focus?, notes? } — trainer only. */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { addDay } from "@/lib/services/plans";
import { dayCreateSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const POST = apiRoute<{ planId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return addDay(actor, dayCreateSchema.parse({ ...body, planId: params.planId }));
  },
  { auth: "trainer" },
);
