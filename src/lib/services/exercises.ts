/**
 * Exercise library: the seeded global list plus each trainer's own
 * custom exercises.
 */
import "server-only";
import { assertTrainer, type Actor } from "@/lib/auth";
import { AppError, fromDbError, notFound } from "@/lib/errors";
import type { Exercise, MuscleCategory } from "@/lib/types";
import type { ExerciseInput } from "@/lib/validation";

/** Escapes the characters that mean "wildcard" in a LIKE pattern. */
function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export async function listExercises(
  actor: Actor,
  filter: { category?: MuscleCategory; q?: string } = {},
): Promise<Exercise[]> {
  let query = actor.supabase.from("exercises").select("*");
  if (filter.category) query = query.eq("category", filter.category);
  if (filter.q) query = query.ilike("name", likePattern(filter.q));
  const { data, error } = await query.order("name", { ascending: true }).limit(500);
  if (error) throw fromDbError(error);
  return (data ?? []) as Exercise[];
}

/**
 * Returns the exercises from `ids` that the caller is allowed to use.
 * A foreign key alone would accept another trainer's private exercise,
 * so plans and logs check here first.
 */
export async function assertExercisesUsable(actor: Actor, ids: string[]): Promise<Map<string, Exercise>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const { data, error } = await actor.supabase.from("exercises").select("*").in("id", unique);
  if (error) throw fromDbError(error);
  const found = new Map((data ?? []).map((exercise) => [exercise.id as string, exercise as Exercise]));
  if (found.size !== unique.length) throw new AppError(400, "One of the exercises is not in your library.");
  return found;
}

function toRow(input: ExerciseInput) {
  return {
    name: input.name,
    category: input.category,
    target_muscles: input.targetMuscles,
    equipment: input.equipment ?? null,
    form_cues: input.formCues,
    image_url: input.imageUrl ?? null,
  };
}

export async function createExercise(actor: Actor, input: ExerciseInput): Promise<Exercise> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("exercises")
    .insert({ ...toRow(input), is_global: false, created_by: actor.userId })
    .select("*")
    .single();
  if (error) {
    throw error.code === "23505" ? new AppError(409, "You already have an exercise with that name.") : fromDbError(error);
  }
  return data as Exercise;
}

export async function updateExercise(actor: Actor, id: string, input: ExerciseInput): Promise<Exercise> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("exercises")
    .update(toRow(input))
    .eq("id", id)
    .eq("created_by", actor.userId)
    .eq("is_global", false)
    .select("*")
    .maybeSingle();
  if (error) {
    throw error.code === "23505" ? new AppError(409, "You already have an exercise with that name.") : fromDbError(error);
  }
  if (!data) throw notFound("That custom exercise");
  return data as Exercise;
}

export async function deleteExercise(actor: Actor, id: string): Promise<void> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("exercises")
    .delete()
    .eq("id", id)
    .eq("created_by", actor.userId)
    .eq("is_global", false)
    .select("id");
  if (error) {
    throw error.code === "23503"
      ? new AppError(409, "This exercise is used in a plan or a session log, so it cannot be deleted.")
      : fromDbError(error);
  }
  if (!data?.length) throw notFound("That custom exercise");
}
