/**
 * Gathers a trainee's facts and asks the AI for a draft plan.
 * Nothing is saved here: the trainer reviews the draft first.
 */
import "server-only";
import type { Actor } from "@/lib/auth";
import { generatePlan } from "@/lib/ai/plan-generator";
import type { GeneratedPlan } from "@/lib/ai/plan-utils";
import { fromDbError } from "@/lib/errors";
import type { Measurement, TraineeDetails } from "@/lib/types";
import type { AiGenerateInput } from "@/lib/validation";
import { listExercises } from "./exercises";
import { assertActiveTrainerOf } from "./roster";

export async function generatePlanForTrainee(actor: Actor, input: AiGenerateInput): Promise<GeneratedPlan> {
  await assertActiveTrainerOf(actor, input.traineeId);

  const [detailsResult, measurementResult, exercises] = await Promise.all([
    actor.supabase.from("trainee_details").select("*").eq("trainee_id", input.traineeId).maybeSingle(),
    actor.supabase
      .from("measurements")
      .select("*")
      .eq("trainee_id", input.traineeId)
      .order("measured_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    listExercises(actor),
  ]);
  if (detailsResult.error) throw fromDbError(detailsResult.error);
  if (measurementResult.error) throw fromDbError(measurementResult.error);

  const details = detailsResult.data as TraineeDetails | null;
  const latest = measurementResult.data as Measurement | null;
  const number = (value: number | null | undefined) => (value === null || value === undefined ? null : Number(value));

  return generatePlan(
    {
      heightCm: number(details?.height_cm),
      weightKg: number(latest?.weight_kg),
      bodyFatPct: number(latest?.body_fat_pct),
      targetWeightKg: number(details?.target_weight_kg),
      goals: details?.fitness_goals ?? null,
      injuries: details?.injury_notes ?? null,
      equipment: details?.equipment_notes ?? null,
      daysPerWeek: input.daysPerWeek,
      sessionMinutes: input.sessionMinutes,
      experience: input.experience,
      focus: input.focus,
    },
    exercises,
  );
}
