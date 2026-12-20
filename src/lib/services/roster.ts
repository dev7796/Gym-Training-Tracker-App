/**
 * Roster: who trains whom.
 *
 * Authorization happens in three layers, in this order:
 *   1. assertTrainer(actor)            - is this caller a trainer at all?
 *   2. assertActiveTrainerOf(...)      - does THIS trainee belong to them?
 *                                        (looked up in the database, never
 *                                        taken from the request)
 *   3. Row-Level Security              - the database repeats both checks.
 */
import "server-only";
import { assertTrainer, type Actor } from "@/lib/auth";
import { AppError, forbidden, fromDbError, notFound } from "@/lib/errors";
import { createAnonClient } from "@/lib/supabase/server";
import {
  MEASUREMENT_INTERVAL_DAYS,
  type Profile,
  type PublicTrainer,
  type RosterEntry,
  type TraineeDetails,
  type TrainerTraineeLink,
} from "@/lib/types";
import { daysSince, toCm, toKg } from "@/lib/units";
import {
  detailsMetricSchema,
  type LinkDecisionInput,
  type RequestTrainerInput,
  type TraineeDetailsInput,
} from "@/lib/validation";

/** The gate for every trainer write. Returns the link when it is active. */
export async function assertActiveTrainerOf(actor: Actor, traineeId: string): Promise<TrainerTraineeLink> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("trainer_trainee_links")
    .select("*")
    .eq("trainer_id", actor.userId) // from the session, not the request
    .eq("trainee_id", traineeId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw forbidden("That trainee is not on your active roster.");
  return data as TrainerTraineeLink;
}

/**
 * The gate for reads that name a trainee: a trainee may read only
 * themselves; a trainer only their active trainees. (RLS would return an
 * empty list anyway; this gives a clear 403 instead.)
 */
export async function assertCanReadTrainee(actor: Actor, traineeId: string): Promise<void> {
  if (actor.profile.role === "trainee") {
    if (actor.userId !== traineeId) throw forbidden();
    return;
  }
  await assertActiveTrainerOf(actor, traineeId);
}

/** Everyone linked to this trainer, with a "measurements due" flag. */
export async function listRoster(actor: Actor): Promise<RosterEntry[]> {
  assertTrainer(actor);
  const { data: links, error } = await actor.supabase
    .from("trainer_trainee_links")
    .select("*")
    .eq("trainer_id", actor.userId)
    .in("status", ["pending", "active"])
    .order("requested_at", { ascending: false });
  if (error) throw fromDbError(error);
  if (!links?.length) return [];

  const traineeIds = links.map((link) => link.trainee_id as string);
  const [profilesResult, measurementsResult] = await Promise.all([
    actor.supabase.from("profiles").select("id, full_name, username, avatar_url, unit_system").in("id", traineeIds),
    actor.supabase
      .from("measurements")
      .select("trainee_id, measured_at")
      .in("trainee_id", traineeIds)
      .order("measured_at", { ascending: false })
      .limit(2000),
  ]);
  if (profilesResult.error) throw fromDbError(profilesResult.error);
  if (measurementsResult.error) throw fromDbError(measurementsResult.error);

  const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id as string, profile]));
  const lastMeasured = new Map<string, string>();
  for (const row of measurementsResult.data ?? []) {
    if (!lastMeasured.has(row.trainee_id)) lastMeasured.set(row.trainee_id, row.measured_at);
  }

  return (links as TrainerTraineeLink[]).flatMap((link) => {
    const trainee = profiles.get(link.trainee_id);
    if (!trainee) return [];
    const last = lastMeasured.get(link.trainee_id) ?? null;
    const since = daysSince(last ?? link.responded_at ?? link.requested_at);
    return [
      {
        link,
        trainee: trainee as RosterEntry["trainee"],
        last_measured_at: last,
        days_since_measurement: since,
        measurement_due: link.status === "active" && since >= MEASUREMENT_INTERVAL_DAYS,
      },
    ];
  });
}

/** Approve, decline or archive a request. Only the link's own trainer can. */
export async function respondToLink(actor: Actor, input: LinkDecisionInput): Promise<TrainerTraineeLink> {
  assertTrainer(actor);
  const { data, error } = await actor.supabase
    .from("trainer_trainee_links")
    .update({ status: input.decision })
    .eq("id", input.linkId)
    .eq("trainer_id", actor.userId)
    .select("*")
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("That request");
  return data as TrainerTraineeLink;
}

export interface TraineeOverview {
  link: TrainerTraineeLink;
  trainee: Profile;
  details: TraineeDetails | null;
}

/** A trainer opening one of their active trainees. */
export async function getTraineeForTrainer(actor: Actor, traineeId: string): Promise<TraineeOverview> {
  const link = await assertActiveTrainerOf(actor, traineeId);
  const [profileResult, detailsResult] = await Promise.all([
    actor.supabase.from("profiles").select("*").eq("id", traineeId).maybeSingle(),
    actor.supabase.from("trainee_details").select("*").eq("trainee_id", traineeId).maybeSingle(),
  ]);
  if (profileResult.error) throw fromDbError(profileResult.error);
  if (detailsResult.error) throw fromDbError(detailsResult.error);
  if (!profileResult.data) throw notFound("That trainee");
  return {
    link,
    trainee: profileResult.data as Profile,
    details: (detailsResult.data as TraineeDetails | null) ?? null,
  };
}

/** Baseline details. RLS: the trainee reads their own; a trainer reads their active trainees'. */
export async function getTraineeDetails(actor: Actor, traineeId: string): Promise<TraineeDetails | null> {
  const { data, error } = await actor.supabase
    .from("trainee_details")
    .select("*")
    .eq("trainee_id", traineeId)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return (data as TraineeDetails | null) ?? null;
}

/** Height, goals, injuries, equipment. Values arrive in the trainer's unit. */
export async function saveTraineeDetails(actor: Actor, input: TraineeDetailsInput): Promise<TraineeDetails> {
  await assertActiveTrainerOf(actor, input.traineeId);

  const metric = detailsMetricSchema.parse({
    height_cm: input.height === undefined ? null : toCm(input.height, input.unitSystem),
    target_weight_kg: input.targetWeight === undefined ? null : toKg(input.targetWeight, input.unitSystem),
  });

  const { data, error } = await actor.supabase
    .from("trainee_details")
    .upsert(
      {
        trainee_id: input.traineeId,
        ...metric,
        fitness_goals: input.fitnessGoals ?? null,
        injury_notes: input.injuryNotes ?? null,
        equipment_notes: input.equipmentNotes ?? null,
        updated_by: actor.userId,
      },
      { onConflict: "trainee_id" },
    )
    .select("*")
    .single();
  if (error) throw fromDbError(error);
  return data as TraineeDetails;
}

// ---- trainee side ----------------------------------------------------------

export interface MyTrainer {
  link: TrainerTraineeLink;
  trainer: Pick<Profile, "id" | "full_name" | "username" | "bio" | "specialties" | "avatar_url"> | null;
}

/** The signed-in trainee's own link (if any) and their trainer's public card. */
export async function getMyTrainer(actor: Actor): Promise<MyTrainer | null> {
  const { data: link, error } = await actor.supabase
    .from("trainer_trainee_links")
    .select("*")
    .eq("trainee_id", actor.userId)
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!link) return null;

  const { data: trainer } = await actor.supabase
    .from("profiles")
    .select("id, full_name, username, bio, specialties, avatar_url")
    .eq("id", link.trainer_id)
    .maybeSingle();
  return { link: link as TrainerTraineeLink, trainer: (trainer as MyTrainer["trainer"]) ?? null };
}

/** A trainee with no trainer (or a declined request) asks one to take them on. */
export async function requestTrainer(actor: Actor, input: RequestTrainerInput): Promise<TrainerTraineeLink> {
  if (actor.profile.role !== "trainee") throw forbidden("Only trainees can request a trainer.");

  let trainerId = input.trainerId;
  if (!trainerId && input.code) {
    const found = await findTrainerByCode(input.code);
    if (!found) throw new AppError(404, "No trainer matches that code or username.");
    trainerId = found.id;
  }
  if (!trainerId) throw new AppError(400, "Pick a trainer or enter an invite code.");

  const existing = await getMyTrainer(actor);
  if (existing?.link.status === "active") throw new AppError(409, "You already have a trainer.");
  if (existing) {
    const { error } = await actor.supabase.from("trainer_trainee_links").delete().eq("id", existing.link.id);
    if (error) throw fromDbError(error);
  }

  // The database trigger checks that trainerId really is a trainer and
  // sends them the "new trainee" notification.
  const { data, error } = await actor.supabase
    .from("trainer_trainee_links")
    .insert({ trainer_id: trainerId, trainee_id: actor.userId })
    .select("*")
    .single();
  if (error) {
    throw error.code === "23514" ? new AppError(404, "That trainer was not found.") : fromDbError(error);
  }
  return data as TrainerTraineeLink;
}

export async function cancelTrainerRequest(actor: Actor): Promise<void> {
  const { error } = await actor.supabase
    .from("trainer_trainee_links")
    .delete()
    .eq("trainee_id", actor.userId)
    .in("status", ["pending", "declined"]);
  if (error) throw fromDbError(error);
}

// ---- public directory (no account needed) ----------------------------------

export async function searchTrainers(query: string): Promise<PublicTrainer[]> {
  const { data, error } = await createAnonClient().rpc("search_trainers", { p_query: query, p_limit: 20 });
  if (error) throw fromDbError(error);
  return (data ?? []) as PublicTrainer[];
}

export async function findTrainerByCode(code: string): Promise<Pick<PublicTrainer, "id" | "full_name" | "username"> | null> {
  const { data, error } = await createAnonClient().rpc("find_trainer_by_code", { p_code: code });
  if (error) throw fromDbError(error);
  return (data?.[0] as Pick<PublicTrainer, "id" | "full_name" | "username"> | undefined) ?? null;
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const { data, error } = await createAnonClient().rpc("username_available", { p_username: username });
  if (error) throw fromDbError(error);
  return data === true;
}
