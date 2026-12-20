/** GET /api/v1/me — the signed-in user's profile and, for a trainee, their trainer link. */
import { apiRoute, preflight } from "@/lib/http";
import { getMyTrainer } from "@/lib/services/roster";
import { countUnread } from "@/lib/services/notifications";

export const OPTIONS = preflight;

export const GET = apiRoute(async ({ actor }) => ({
  profile: actor.profile,
  email: actor.email,
  unreadNotifications: await countUnread(actor),
  trainer: actor.profile.role === "trainee" ? await getMyTrainer(actor) : null,
}));
