/**
 * Workout plans: Draft -> "Share to Trainee" -> Published.
 *
 * A draft is visible only to the trainer. Publishing flips the status;
 * a database trigger then notifies the trainee. Every write first loads
 * the plan by id AND the caller's own trainer id, so a trainer can never
 * reach another trainer's plan by guessing an id.
 */
import "server-only";
import { assertTrainer, type Actor } from "@/lib/auth";
import { AppError, fromDbError, notFound } from "@/lib/errors";
import type {
  WorkoutDay,
  WorkoutDayWithExercises,
  WorkoutExercise,
  WorkoutPlan,
  WorkoutPlanFull,
} from "@/lib/types";
import type {
  DayCreateInput,
  DayUpdateInput,
  PlanCreateInput,
  PlanUpdateInput,
  SaveGeneratedPlanInput,
  WorkoutExerciseCreateInput,
  WorkoutExerciseUpdateInput,
} from "@/lib/validation";
import { assertExercisesUsable } from "./exercises";
import { assertActiveTrainerOf } from "./roster";

const PLAN_WITH_DAYS = "*, days:workout_days(*, exercises:workout_exercises(*, exercise:exercises(*)))";

function sortPlan(plan: WorkoutPlanFull): WorkoutPlanFull {
  const days = [...(plan.days ?? [])]
    .sort((a, b) => a.day_number - b.day_number)
    .map((day) => ({ ...day, exercises: [...(day.exercises ?? [])].sort((a, b) => a.position - b.position) }));
  return { ...plan, days };
}

// ---- reads (RLS: trainer sees their own, trainee sees published only) ----

export async function listPlans(actor: Actor, traineeId: string): Promise<WorkoutPlan[]> {
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .select("*")
    .eq("trainee_id", traineeId)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw fromDbError(error);
  return (data ?? []) as WorkoutPlan[];
}

export async function getPlan(actor: Actor, planId: string): Promise<WorkoutPlanFull> {
  const { data, error } = await actor.supabase.from("workout_plans").select(PLAN_WITH_DAYS).eq("id", planId).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("That plan");
  return sortPlan(data as unknown as WorkoutPlanFull);
}

/** Every plan for one trainee WITH its days and exercises (drafts included for the trainer). */
export async function listPlansFull(actor: Actor, traineeId: string): Promise<WorkoutPlanFull[]> {
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .select(PLAN_WITH_DAYS)
    .eq("trainee_id", traineeId)
    .order("updated_at", { ascending: false })
    .limit(30);
  if (error) throw fromDbError(error);
  return ((data ?? []) as unknown as WorkoutPlanFull[]).map(sortPlan);
}

/** The trainee's dashboard: every plan that has been shared with them. */
export async function listPublishedPlans(actor: Actor, traineeId: string): Promise<WorkoutPlanFull[]> {
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .select(PLAN_WITH_DAYS)
    .eq("trainee_id", traineeId)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(20);
  if (error) throw fromDbError(error);
  return ((data ?? []) as unknown as WorkoutPlanFull[]).map(sortPlan);
}

// ---- ownership gates ---------------------------------------------------------

async function loadOwnedPlan(actor: Actor, planId: string, requireActiveLink = true): Promise<WorkoutPlan> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .select("*")
    .eq("id", planId)
    .eq("trainer_id", actor.userId) // from the session
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("That plan");
  if (requireActiveLink) await assertActiveTrainerOf(actor, data.trainee_id);
  return data as WorkoutPlan;
}

async function loadOwnedDay(actor: Actor, dayId: string): Promise<WorkoutDay> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase.from("workout_days").select("*").eq("id", dayId).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("That day");
  await loadOwnedPlan(actor, data.plan_id);
  return data as WorkoutDay;
}

async function loadOwnedWorkoutExercise(actor: Actor, id: string): Promise<WorkoutExercise> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase.from("workout_exercises").select("*").eq("id", id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("That exercise");
  await loadOwnedDay(actor, data.day_id);
  return data as WorkoutExercise;
}

// ---- plan ------------------------------------------------------------------------

export async function createPlan(actor: Actor, input: PlanCreateInput): Promise<WorkoutPlan> {
  await assertActiveTrainerOf(actor, input.traineeId);
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .insert({ trainer_id: actor.userId, trainee_id: input.traineeId, title: input.title, notes: input.notes ?? null })
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutPlan;
}

export async function updatePlan(actor: Actor, input: PlanUpdateInput): Promise<WorkoutPlan> {
  await loadOwnedPlan(actor, input.planId);
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .update({ title: input.title, notes: input.notes ?? null })
    .eq("id", input.planId)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutPlan;
}

export async function deletePlan(actor: Actor, planId: string): Promise<void> {
  await loadOwnedPlan(actor, planId, false);
  const { error } = await actor.supabase.from("workout_plans").delete().eq("id", planId);
  if (error) throw fromDbError(error);
}

/** "Share to Trainee". The plan must have at least one exercise. */
export async function publishPlan(actor: Actor, planId: string): Promise<WorkoutPlan> {
  await loadOwnedPlan(actor, planId);
  const plan = await getPlan(actor, planId);
  if (!plan.days.some((day) => day.exercises.length > 0)) {
    throw new AppError(400, "Add at least one exercise before sharing the plan.");
  }
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .update({ status: "published" })
    .eq("id", planId)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutPlan;
}

/** Pull a shared plan back to draft. The trainee stops seeing it. */
export async function unpublishPlan(actor: Actor, planId: string): Promise<WorkoutPlan> {
  await loadOwnedPlan(actor, planId);
  const { data, error } = await actor.supabase
    .from("workout_plans")
    .update({ status: "draft" })
    .eq("id", planId)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutPlan;
}

// ---- days ------------------------------------------------------------------------

export async function addDay(actor: Actor, input: DayCreateInput): Promise<WorkoutDay> {
  await loadOwnedPlan(actor, input.planId);
  const { data, error } = await actor.supabase
    .from("workout_days")
    .insert({
      plan_id: input.planId,
      day_number: input.dayNumber,
      title: input.title,
      weekday: input.weekday ?? null,
      focus: input.focus ?? null,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();
  if (error) {
    throw error.code === "23505" ? new AppError(409, "That day number is already in the plan.") : fromDbError(error);
  }
  return data as WorkoutDay;
}

export async function updateDay(actor: Actor, input: DayUpdateInput): Promise<WorkoutDay> {
  await loadOwnedDay(actor, input.dayId);
  const { data, error } = await actor.supabase
    .from("workout_days")
    .update({
      title: input.title,
      weekday: input.weekday ?? null,
      focus: input.focus ?? null,
      notes: input.notes ?? null,
    })
    .eq("id", input.dayId)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutDay;
}

export async function deleteDay(actor: Actor, dayId: string): Promise<void> {
  await loadOwnedDay(actor, dayId);
  const { error } = await actor.supabase.from("workout_days").delete().eq("id", dayId);
  if (error) throw fromDbError(error);
}

// ---- exercises inside a day ------------------------------------------------------

export async function addWorkoutExercise(actor: Actor, input: WorkoutExerciseCreateInput): Promise<WorkoutExercise> {
  await loadOwnedDay(actor, input.dayId);
  await assertExercisesUsable(actor, [input.exerciseId]);

  const { count, error: countError } = await actor.supabase
    .from("workout_exercises")
    .select("id", { count: "exact", head: true })
    .eq("day_id", input.dayId);
  if (countError) throw fromDbError(countError);
  if ((count ?? 0) >= 20) throw new AppError(400, "A day can hold up to 20 exercises.");

  const { data, error } = await actor.supabase
    .from("workout_exercises")
    .insert({
      day_id: input.dayId,
      exercise_id: input.exerciseId,
      position: count ?? 0,
      target_sets: input.targetSets,
      target_reps: input.targetReps,
      rest_seconds: input.restSeconds,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutExercise;
}

export async function updateWorkoutExercise(actor: Actor, input: WorkoutExerciseUpdateInput): Promise<WorkoutExercise> {
  await loadOwnedWorkoutExercise(actor, input.id);
  const { data, error } = await actor.supabase
    .from("workout_exercises")
    .update({
      target_sets: input.targetSets,
      target_reps: input.targetReps,
      rest_seconds: input.restSeconds,
      notes: input.notes ?? null,
      ...(input.position === undefined ? {} : { position: input.position }),
    })
    .eq("id", input.id)
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutExercise;
}

export async function removeWorkoutExercise(actor: Actor, id: string): Promise<void> {
  await loadOwnedWorkoutExercise(actor, id);
  const { error } = await actor.supabase.from("workout_exercises").delete().eq("id", id);
  if (error) throw fromDbError(error);
}

// ---- save a whole plan at once (AI result, after the trainer's edits) ------------

export async function saveGeneratedPlan(actor: Actor, input: SaveGeneratedPlanInput): Promise<WorkoutPlan> {
  await assertActiveTrainerOf(actor, input.traineeId);
  await assertExercisesUsable(
    actor,
    input.days.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseId)),
  );
  if (new Set(input.days.map((day) => day.dayNumber)).size !== input.days.length) {
    throw new AppError(400, "Two days have the same day number.");
  }

  const { data: plan, error: planError } = await actor.supabase
    .from("workout_plans")
    .insert({
      trainer_id: actor.userId,
      trainee_id: input.traineeId,
      title: input.title,
      notes: input.notes ?? null,
      source: input.source,
      status: "draft", // always a draft: the trainer shares it on purpose
    })
    .select("*")
    .single();
  if (planError) throw fromDbError(planError);

  try {
    const { data: days, error: daysError } = await actor.supabase
      .from("workout_days")
      .insert(
        input.days.map((day) => ({
          plan_id: plan.id,
          day_number: day.dayNumber,
          title: day.title,
          focus: day.focus ?? null,
        })),
      )
      .select("id, day_number");
    if (daysError) throw fromDbError(daysError);

    const dayIdByNumber = new Map((days ?? []).map((day) => [day.day_number as number, day.id as string]));
    const rows = input.days.flatMap((day) =>
      day.exercises.map((exercise, index) => ({
        day_id: dayIdByNumber.get(day.dayNumber)!,
        exercise_id: exercise.exerciseId,
        position: index,
        target_sets: exercise.targetSets,
        target_reps: exercise.targetReps,
        rest_seconds: exercise.restSeconds,
        notes: exercise.notes ?? null,
      })),
    );
    if (rows.length) {
      const { error: rowsError } = await actor.supabase.from("workout_exercises").insert(rows);
      if (rowsError) throw fromDbError(rowsError);
    }
  } catch (error) {
    // No half-saved plans: remove the header (its days cascade).
    await actor.supabase.from("workout_plans").delete().eq("id", plan.id);
    throw error;
  }

  return plan as WorkoutPlan;
}

export type { WorkoutDayWithExercises };
