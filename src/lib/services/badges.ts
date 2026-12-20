/**
 * Badges are awarded by database triggers (see supabase/schema.sql,
 * section 5). This file only READS them, and works out which ones are new
 * after a write so the UI can celebrate.
 */
import "server-only";
import type { Actor } from "@/lib/auth";
import { fromDbError } from "@/lib/errors";
import type { Badge } from "@/lib/types";

/** RLS decides: a trainee sees their own, a trainer sees their active trainees'. */
export async function listBadges(actor: Actor, traineeId: string, limit = 100): Promise<Badge[]> {
  const { data, error } = await actor.supabase
    .from("badges")
    .select("*")
    .eq("trainee_id", traineeId)
    .order("awarded_at", { ascending: false })
    .limit(limit);
  if (error) throw fromDbError(error);
  return (data ?? []) as Badge[];
}

/** Timestamp of the newest badge. Take it BEFORE a write. */
export async function badgeWatermark(actor: Actor, traineeId: string): Promise<string | null> {
  const { data, error } = await actor.supabase
    .from("badges")
    .select("awarded_at")
    .eq("trainee_id", traineeId)
    .order("awarded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return (data?.awarded_at as string | undefined) ?? null;
}

/** Badges awarded after the watermark. Call it AFTER the write. */
export async function badgesSince(actor: Actor, traineeId: string, watermark: string | null): Promise<Badge[]> {
  let query = actor.supabase.from("badges").select("*").eq("trainee_id", traineeId);
  if (watermark) query = query.gt("awarded_at", watermark);
  const { data, error } = await query.order("awarded_at", { ascending: true }).limit(50);
  if (error) throw fromDbError(error);
  return (data ?? []) as Badge[];
}
