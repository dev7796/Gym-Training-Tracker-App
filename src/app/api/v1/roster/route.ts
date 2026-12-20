/** GET /api/v1/roster — trainer: pending and active trainees, with "measurements due" flags. */
import { apiRoute, preflight } from "@/lib/http";
import { listRoster } from "@/lib/services/roster";

export const OPTIONS = preflight;

export const GET = apiRoute(async ({ actor }) => listRoster(actor), { auth: "trainer" });
