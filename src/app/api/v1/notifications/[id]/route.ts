/**
 * PATCH  /api/v1/notifications/:id   mark one as read
 * DELETE /api/v1/notifications/:id   dismiss it
 */
import { apiRoute, preflight } from "@/lib/http";
import { deleteNotification, markRead } from "@/lib/services/notifications";
import { idSchema } from "@/lib/validation";

export const OPTIONS = preflight;

export const PATCH = apiRoute<{ id: string }>(async ({ actor, params }) => {
  await markRead(actor, idSchema.parse(params.id));
});

export const DELETE = apiRoute<{ id: string }>(async ({ actor, params }) => {
  await deleteNotification(actor, idSchema.parse(params.id));
});
