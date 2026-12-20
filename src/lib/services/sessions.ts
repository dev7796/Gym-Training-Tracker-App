/**
 * Live training sessions and the sets lifted in them.
 *
 * The trainer starts a session, logs each set, then completes it.
 * Database triggers award PR and streak badges as rows are written.
 */
import "server-only";
import { assertTrainer, type Actor } from "@/lib/auth";
import { AppError, fromDbError, notFound } from "@/lib/errors";
import type {
  Badge,
  Exercise,
  ExerciseHistory,
  Profile,
  SessionLog,
  WorkoutDayWithExercises,
  WorkoutSession,
} from "@/lib/types";
import { lbToKg } from "@/lib/units";
import type { LogSetInput, SessionStartInput } from "@/lib/validation";
import { badgeWatermark, badgesSince } from "./badges";
import { assertExercisesUsable } from "./exercises";
import { assertActiveTrainerOf } from "./roster";

const DAY_WITH_EXERCISES = "*, exercises:workout_exercises(*, exercise:exercises(*))";

/** Loads a session the caller runs, and re-checks the roster. */
async function loadOwnedSession(actor: Actor, sessionId: string): Promise<WorkoutSession> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("workout_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("trainer_id", actor.userId) // from the session cookie, not the request
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("That session");
  await assertActiveTrainerOf(actor, data.trainee_id);
  return data as WorkoutSession;
}

export async function startSession(actor: Actor, input: SessionStartInput): Promise<WorkoutSession> {
  await assertActiveTrainerOf(actor, input.traineeId);

  let planId: string | null = null;
  if (input.dayId) {
    // The day must belong to a plan this trainer wrote for THIS trainee.
    const { data: day, error } = await actor.supabase
      .from("workout_days")
      .select("id, plan:workout_plans!inner(id, trainer_id, trainee_id)")
      .eq("id", input.dayId)
      .maybeSingle();
    if (error) throw fromDbError(error);
    const plan = (Array.isArray(day?.plan) ? day?.plan[0] : day?.plan) as
      | { id: string; trainer_id: string; trainee_id: string }
      | undefined;
    if (!plan || plan.trainer_id !== actor.userId || plan.trainee_id !== input.traineeId) {
      throw notFound("That workout day");
    }
    planId = plan.id;
  }

  const { data, error } = await actor.supabase
    .from("workout_sessions")
    .insert({
      trainee_id: input.traineeId,
      trainer_id: actor.userId,
      plan_id: planId,
      day_id: input.dayId ?? null,
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as WorkoutSession;
}

export interface SessionView {
  session: WorkoutSession;
  trainee: Pick<Profile, "id" | "full_name" | "unit_system">;
  /** The planned day, when the session was started from one. */
  day: WorkoutDayWithExercises | null;
  logs: SessionLog[];
  /** Every exercise that appears in the plan or the logs. */
  exercises: Record<string, Exercise>;
  /** Best and last lift from BEFORE this session, keyed by exercise id. */
  history: Record<string, ExerciseHistory>;
}

/** Everything the live tracker screen needs in one call. */
export async function getSessionView(actor: Actor, sessionId: string): Promise<SessionView> {
  const session = await loadOwnedSession(actor, sessionId);

  const [traineeResult, dayResult, logsResult] = await Promise.all([
    actor.supabase.from("profiles").select("id, full_name, unit_system").eq("id", session.trainee_id).maybeSingle(),
    session.day_id
      ? actor.supabase.from("workout_days").select(DAY_WITH_EXERCISES).eq("id", session.day_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    actor.supabase
      .from("session_logs")
      .select("*")
      .eq("session_id", sessionId)
      .order("logged_at", { ascending: true })
      .limit(500),
  ]);
  if (traineeResult.error) throw fromDbError(traineeResult.error);
  if (dayResult.error) throw fromDbError(dayResult.error);
  if (logsResult.error) throw fromDbError(logsResult.error);
  if (!traineeResult.data) throw notFound("That trainee");

  const day = dayResult.data as unknown as WorkoutDayWithExercises | null;
  if (day) day.exercises = [...(day.exercises ?? [])].sort((a, b) => a.position - b.position);
  const logs = (logsResult.data ?? []) as SessionLog[];

  const exercises: Record<string, Exercise> = {};
  for (const item of day?.exercises ?? []) exercises[item.exercise_id] = item.exercise;
  const missing = [...new Set(logs.map((log) => log.exercise_id))].filter((id) => !exercises[id]);
  if (missing.length) {
    const { data } = await actor.supabase.from("exercises").select("*").in("id", missing);
    for (const exercise of (data ?? []) as Exercise[]) exercises[exercise.id] = exercise;
  }

  return {
    session,
    trainee: traineeResult.data as SessionView["trainee"],
    day,
    logs,
    exercises,
    history: await getExerciseHistory(actor, session.trainee_id, Object.keys(exercises), sessionId),
  };
}

/** Previous best and last lifted weight, for progressive overload. */
export async function getExerciseHistory(
  actor: Actor,
  traineeId: string,
  exerciseIds: string[],
  excludeSessionId?: string,
): Promise<Record<string, ExerciseHistory>> {
  if (!exerciseIds.length) return {};
  const { data, error } = await actor.supabase.rpc("exercise_history", {
    p_trainee: traineeId,
    p_exercises: exerciseIds,
    p_exclude_session: excludeSessionId ?? null,
  });
  if (error) throw fromDbError(error);

  const out: Record<string, ExerciseHistory> = {};
  for (const row of (data ?? []) as ExerciseHistory[]) {
    out[row.exercise_id] = {
      exercise_id: row.exercise_id,
      best_weight_kg: Number(row.best_weight_kg),
      last_weight_kg: Number(row.last_weight_kg),
      last_reps: Number(row.last_reps),
      last_logged_at: row.last_logged_at,
    };
  }
  return out;
}

export interface LogResult {
  log: SessionLog;
  /** A PR badge, when this set beat the previous best. */
  newBadges: Badge[];
}

export async function logSet(actor: Actor, input: LogSetInput): Promise<LogResult> {
  const session = await loadOwnedSession(actor, input.sessionId);
  if (session.completed_at) throw new AppError(409, "This session is already completed.");
  await assertExercisesUsable(actor, [input.exerciseId]);

  const weightKg = input.unit === "lb" ? lbToKg(input.weight) : Math.round(input.weight * 100) / 100;
  if (weightKg > 1000) throw new AppError(400, "That weight looks too high.");

  const watermark = await badgeWatermark(actor, session.trainee_id);

  const { data, error } = await actor.supabase
    .from("session_logs")
    .insert({
      session_id: session.id,
      trainee_id: session.trainee_id, // the trigger overwrites this from the session row anyway
      exercise_id: input.exerciseId,
      workout_exercise_id: input.workoutExerciseId ?? null,
      set_number: input.setNumber,
      weight_kg: weightKg,
      reps: input.reps,
      notes: input.notes ?? null,
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error);

  return { log: data as SessionLog, newBadges: await badgesSince(actor, session.trainee_id, watermark) };
}

export async function deleteLog(actor: Actor, logId: string): Promise<void> {
  assertTrainer(actor);
  const { data: log, error: readError } = await actor.supabase
    .from("session_logs")
    .select("id, session_id")
    .eq("id", logId)
    .maybeSingle();
  if (readError) throw fromDbError(readError);
  if (!log) throw notFound("That set");
  await loadOwnedSession(actor, log.session_id);

  const { error } = await actor.supabase.from("session_logs").delete().eq("id", logId);
  if (error) throw fromDbError(error);
}

export interface CompleteResult {
  session: WorkoutSession;
  /** A streak badge, when this session reached a milestone. */
  newBadges: Badge[];
}

export async function completeSession(actor: Actor, sessionId: string, notes?: string): Promise<CompleteResult> {
  const session = await loadOwnedSession(actor, sessionId);
  if (session.completed_at) return { session, newBadges: [] };

  const watermark = await badgeWatermark(actor, session.trainee_id);
  const { data, error } = await actor.supabase
    .from("workout_sessions")
    .update({ completed_at: new Date().toISOString(), ...(notes ? { notes } : {}) })
    .eq("id", sessionId)
    .select("*")
    .single();
  if (error) throw fromDbError(error);

  return { session: data as WorkoutSession, newBadges: await badgesSince(actor, session.trainee_id, watermark) };
}

export interface SessionSummary extends WorkoutSession {
  logs: (SessionLog & { exercise: Pick<Exercise, "id" | "name" | "category"> | null })[];
}

/** Past sessions with their sets. RLS: the trainee, or the trainer who ran them. */
export async function listSessions(actor: Actor, traineeId: string, limit = 30): Promise<SessionSummary[]> {
  const { data, error } = await actor.supabase
    .from("workout_sessions")
    .select("*, logs:session_logs(*, exercise:exercises(id, name, category))")
    .eq("trainee_id", traineeId)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw fromDbError(error);
  return ((data ?? []) as unknown as SessionSummary[]).map((session) => ({
    ...session,
    logs: [...(session.logs ?? [])].sort(
      (a, b) => a.logged_at.localeCompare(b.logged_at) || a.set_number - b.set_number,
    ),
  }));
}
