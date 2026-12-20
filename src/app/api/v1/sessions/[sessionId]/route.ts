/**
 * GET   /api/v1/sessions/:sessionId   trainer: the live tracker view
 *                                      (planned exercises, logged sets, previous best / last lift)
 * POST  /api/v1/sessions/:sessionId   trainer: log one set
 *                                      { exerciseId, setNumber, weight, unit: "kg"|"lb", reps, notes? }
 * PATCH /api/v1/sessions/:sessionId   trainer: complete the session  { notes? }
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { completeSession, getSessionView, logSet } from "@/lib/services/sessions";
import { idSchema, logSetSchema, sessionCompleteSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ sessionId: string }>(
  async ({ actor, params }) => getSessionView(actor, idSchema.parse(params.sessionId)),
  { auth: "trainer" },
);

export const POST = apiRoute<{ sessionId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return logSet(actor, logSetSchema.parse({ ...body, sessionId: params.sessionId }));
  },
  { auth: "trainer" },
);

export const PATCH = apiRoute<{ sessionId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    const input = sessionCompleteSchema.parse({ ...body, sessionId: params.sessionId });
    return completeSession(actor, input.sessionId, input.notes);
  },
  { auth: "trainer" },
);
