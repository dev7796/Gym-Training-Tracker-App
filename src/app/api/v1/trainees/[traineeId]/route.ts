/**
 * GET   /api/v1/trainees/:traineeId   trainer: profile, link and baseline details
 * PATCH /api/v1/trainees/:traineeId   trainer: save baseline details
 */
import { apiRoute, preflight, readJson } from "@/lib/http";
import { getTraineeForTrainer, saveTraineeDetails } from "@/lib/services/roster";
import { idSchema, traineeDetailsSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ traineeId: string }>(
  async ({ actor, params }) => getTraineeForTrainer(actor, idSchema.parse(params.traineeId)),
  { auth: "trainer" },
);

export const PATCH = apiRoute<{ traineeId: string }>(
  async ({ actor, params, request }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    return saveTraineeDetails(actor, traineeDetailsSchema.parse({ ...body, traineeId: params.traineeId }));
  },
  { auth: "trainer" },
);
