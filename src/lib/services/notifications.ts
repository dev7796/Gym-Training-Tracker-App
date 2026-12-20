/**
 * In-app notifications. Rows are created by database triggers and the
 * cron job only. A user can read, mark read and delete their own.
 */
import "server-only";
import type { Actor } from "@/lib/auth";
import { fromDbError } from "@/lib/errors";
import type { AppNotification } from "@/lib/types";

export async function listNotifications(
  actor: Actor,
  options: { limit?: number; unreadOnly?: boolean } = {},
): Promise<AppNotification[]> {
  let query = actor.supabase.from("notifications").select("*").eq("user_id", actor.userId);
  if (options.unreadOnly) query = query.is("read_at", null);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(Math.min(options.limit ?? 50, 100));
  if (error) throw fromDbError(error);
  return (data ?? []) as AppNotification[];
}

export async function countUnread(actor: Actor): Promise<number> {
  const { count, error } = await actor.supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", actor.userId)
    .is("read_at", null);
  if (error) throw fromDbError(error);
  return count ?? 0;
}

/** Marks one notification read, or all of them when no id is given. */
export async function markRead(actor: Actor, notificationId?: string): Promise<void> {
  let query = actor.supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", actor.userId)
    .is("read_at", null);
  if (notificationId) query = query.eq("id", notificationId);
  const { error } = await query;
  if (error) throw fromDbError(error);
}

export async function deleteNotification(actor: Actor, notificationId: string): Promise<void> {
  const { error } = await actor.supabase
    .from("notifications")
    .delete()
    .eq("id", notificationId)
    .eq("user_id", actor.userId);
  if (error) throw fromDbError(error);
}
