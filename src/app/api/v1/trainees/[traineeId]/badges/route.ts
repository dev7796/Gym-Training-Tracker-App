/** GET /api/v1/trainees/:traineeId/badges — the trainee, or their trainer. Read-only. */
import { apiRoute, preflight } from "@/lib/http";
import { listBadges } from "@/lib/services/badges";
import { assertCanReadTrainee } from "@/lib/services/roster";
import { idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = apiRoute<{ traineeId: string }>(async ({ actor, params }) => {
  const traineeId = idSchema.parse(params.traineeId);
  await assertCanReadTrainee(actor, traineeId);
  return listBadges(actor, traineeId);
});
