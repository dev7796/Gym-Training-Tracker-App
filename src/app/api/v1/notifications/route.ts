/**
 * GET   /api/v1/notifications?unread=1   the caller's own notifications
 * PATCH /api/v1/notifications            mark all as read
 */
import { apiRoute, preflight } from "@/lib/http";
import { countUnread, listNotifications, markRead } from "@/lib/services/notifications";

export const OPTIONS = preflight;

export const GET = apiRoute(async ({ actor, request }) => {
  const unreadOnly = new URL(request.url).searchParams.get("unread") === "1";
  const [items, unread] = await Promise.all([listNotifications(actor, { unreadOnly }), countUnread(actor)]);
  return { items, unread };
});

export const PATCH = apiRoute(async ({ actor }) => {
  await markRead(actor);
  return { unread: 0 };
});
