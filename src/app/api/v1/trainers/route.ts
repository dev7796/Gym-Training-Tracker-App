/**
 * GET /api/v1/trainers?q=alex      public directory search
 * GET /api/v1/trainers?code=AB12   exact invite code or username
 * POST /api/v1/trainers { trainerId | code }   trainee: request this trainer
 *
 * The GET is public (used on the sign-up page) and rate limited per IP.
 */
import { apiRoute, preflight, publicApiRoute, readJson } from "@/lib/http";
import { findTrainerByCode, requestTrainer, searchTrainers } from "@/lib/services/roster";
import { requestTrainerSchema, trainerSearchSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const GET = publicApiRoute(
  async ({ request }) => {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    if (code !== null) {
      const { q } = trainerSearchSchema.parse({ q: code });
      const trainer = q ? await findTrainerByCode(q) : null;
      return trainer ? [trainer] : [];
    }
    const { q } = trainerSearchSchema.parse({ q: url.searchParams.get("q") ?? "" });
    return searchTrainers(q);
  },
  { limit: "directory" },
);

export const POST = apiRoute(async ({ actor, request }) =>
  requestTrainer(actor, requestTrainerSchema.parse(await readJson(request))),
);
