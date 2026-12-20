/**
 * GET  /api/v1/trainees/:traineeId/measurements   the trainee, or their trainer
 * POST /api/v1/trainees/:traineeId/measurements   trainer only
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { addMeasurement, listMeasurements } from "@/lib/services/measurements";
import { assertCanReadTrainee } from "@/lib/services/roster";
import { idSchema, measurementSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ traineeId: string }>(async ({ actor, params }) => {
  const traineeId = idSchema.parse(params.traineeId);
  await assertCanReadTrainee(actor, traineeId);
  return listMeasurements(actor, traineeId);
});

export const POST = apiRoute<{ traineeId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return addMeasurement(actor, measurementSchema.parse({ ...body, traineeId: params.traineeId }));
  },
  { auth: "trainer" },
);
