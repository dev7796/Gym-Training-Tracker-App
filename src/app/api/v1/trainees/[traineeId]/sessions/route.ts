/**
 * GET  /api/v1/trainees/:traineeId/sessions   past sessions with their sets
 * POST /api/v1/trainees/:traineeId/sessions   trainer: start a live session  { dayId? }
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { assertCanReadTrainee } from "@/lib/services/roster";
import { listSessions, startSession } from "@/lib/services/sessions";
import { idSchema, sessionStartSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ traineeId: string }>(async ({ actor, params }) => {
  const traineeId = idSchema.parse(params.traineeId);
  await assertCanReadTrainee(actor, traineeId);
  return listSessions(actor, traineeId);
});

export const POST = apiRoute<{ traineeId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return startSession(actor, sessionStartSchema.parse({ ...body, traineeId: params.traineeId }));
  },
  { auth: "trainer" },
);
