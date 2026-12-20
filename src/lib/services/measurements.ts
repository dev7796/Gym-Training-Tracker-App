/**
 * Bi-weekly body measurements. Every entry is a new row, so the charts
 * have a history. Only the trainee's active trainer can write.
 */
import "server-only";
import type { Actor } from "@/lib/auth";
import { fromDbError, notFound } from "@/lib/errors";
import type { Badge, Measurement } from "@/lib/types";
import { toCm, toKg } from "@/lib/units";
import { measurementMetricSchema, type MeasurementInput } from "@/lib/validation";
import { badgeWatermark, badgesSince } from "./badges";
import { assertActiveTrainerOf } from "./roster";

/** Oldest first, ready for a chart. RLS limits this to the trainee and their trainer. */
export async function listMeasurements(actor: Actor, traineeId: string): Promise<Measurement[]> {
  const { data, error } = await actor.supabase
    .from("measurements")
    .select("*")
    .eq("trainee_id", traineeId)
    .order("measured_at", { ascending: true })
    .limit(500);
  if (error) throw fromDbError(error);
  return (data ?? []) as Measurement[];
}

export interface MeasurementResult {
  measurement: Measurement;
  /** Badges this entry unlocked (weight-loss / body-fat milestones). */
  newBadges: Badge[];
}

export async function addMeasurement(actor: Actor, input: MeasurementInput): Promise<MeasurementResult> {
  await assertActiveTrainerOf(actor, input.traineeId);

  const length = (value: number | undefined) => (value === undefined ? null : toCm(value, input.unitSystem));
  const metric = measurementMetricSchema.parse({
    weight_kg: input.weight === undefined ? null : toKg(input.weight, input.unitSystem),
    body_fat_pct: input.bodyFatPct ?? null,
    chest_cm: length(input.chest),
    waist_cm: length(input.waist),
    hips_cm: length(input.hips),
    arms_cm: length(input.arms),
    thighs_cm: length(input.thighs),
  });

  const watermark = await badgeWatermark(actor, input.traineeId);

  const { data, error } = await actor.supabase
    .from("measurements")
    .insert({
      trainee_id: input.traineeId,
      ...metric,
      notes: input.notes ?? null,
      ...(input.measuredAt ? { measured_at: input.measuredAt } : {}),
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error);

  return {
    measurement: data as Measurement,
    newBadges: await badgesSince(actor, input.traineeId, watermark),
  };
}

export async function deleteMeasurement(actor: Actor, measurementId: string): Promise<void> {
  // Find out whose row it is from the database, then check the roster.
  const { data: row, error: readError } = await actor.supabase
    .from("measurements")
    .select("id, trainee_id")
    .eq("id", measurementId)
    .maybeSingle();
  if (readError) throw fromDbError(readError);
  if (!row) throw notFound("That measurement");
  await assertActiveTrainerOf(actor, row.trainee_id);

  const { error } = await actor.supabase.from("measurements").delete().eq("id", measurementId);
  if (error) throw fromDbError(error);
}
