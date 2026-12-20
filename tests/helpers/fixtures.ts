/**
 * Ready-made rows and an Actor for unit tests. Override only what a test cares about:
 *
 *   const actor = makeActor({ role: "trainee" });
 *   const plan = makePlan({ status: "published" });
 */
import type { Actor } from "@/lib/auth";
import type {
  AppNotification,
  Badge,
  Exercise,
  Measurement,
  Profile,
  SessionLog,
  TraineeDetails,
  TrainerTraineeLink,
  UserRole,
  WorkoutDay,
  WorkoutExercise,
  WorkoutPlan,
  WorkoutSession,
} from "@/lib/types";
import { createSupabaseMock, type SupabaseMock } from "./supabase";

export const IDS = {
  trainer: "11111111-1111-4111-8111-111111111111",
  trainee: "22222222-2222-4222-8222-222222222222",
  otherTrainer: "33333333-3333-4333-8333-333333333333",
  link: "44444444-4444-4444-8444-444444444444",
  plan: "55555555-5555-4555-8555-555555555555",
  day: "66666666-6666-4666-8666-666666666666",
  exercise: "77777777-7777-4777-8777-777777777777",
  workoutExercise: "88888888-8888-4888-8888-888888888888",
  session: "99999999-9999-4999-8999-999999999999",
  log: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  measurement: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  badge: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  notification: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
} as const;

const NOW = "2026-12-20T12:00:00.000Z";

export function makeProfile(overrides: Partial<Profile> = {}): Profile {
  const role = overrides.role ?? "trainer";
  return {
    id: role === "trainer" ? IDS.trainer : IDS.trainee,
    role,
    full_name: role === "trainer" ? "Alex Coach" : "Ana Trainee",
    username: role === "trainer" ? "alex_coach" : "ana",
    invite_code: role === "trainer" ? "ABCD1234" : null,
    bio: null,
    specialties: null,
    avatar_url: null,
    is_public: true,
    unit_system: "metric",
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

/** An Actor backed by a fake Supabase client. `db` is the mock, for queueing results. */
export function makeActor(
  options: { role?: UserRole; profile?: Partial<Profile>; db?: SupabaseMock } = {},
): Actor & { db: SupabaseMock } {
  const db = options.db ?? createSupabaseMock();
  const profile = makeProfile({ role: options.role ?? "trainer", ...options.profile });
  return { supabase: db.client, userId: profile.id, email: `${profile.username}@example.test`, profile, db };
}

export function makeLink(overrides: Partial<TrainerTraineeLink> = {}): TrainerTraineeLink {
  return {
    id: IDS.link, trainer_id: IDS.trainer, trainee_id: IDS.trainee, status: "active",
    requested_at: NOW, responded_at: NOW, ...overrides,
  };
}

export function makeDetails(overrides: Partial<TraineeDetails> = {}): TraineeDetails {
  return {
    trainee_id: IDS.trainee, height_cm: 170, target_weight_kg: 72, fitness_goals: "Lose fat",
    injury_notes: null, equipment_notes: null, updated_by: IDS.trainer, updated_at: NOW, ...overrides,
  };
}

export function makeMeasurement(overrides: Partial<Measurement> = {}): Measurement {
  return {
    id: IDS.measurement, trainee_id: IDS.trainee, recorded_by: IDS.trainer, measured_at: NOW,
    weight_kg: 80, body_fat_pct: 25, chest_cm: null, waist_cm: 90, hips_cm: null, arms_cm: null,
    thighs_cm: null, notes: null, created_at: NOW, ...overrides,
  };
}

export function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: IDS.exercise, name: "Barbell Bench Press", category: "chest", target_muscles: ["Chest", "Triceps"],
    equipment: "Barbell", form_cues: ["Feet flat", "Bar to mid chest"], image_url: null, is_global: true,
    created_by: null, created_at: NOW, ...overrides,
  };
}

export function makePlan(overrides: Partial<WorkoutPlan> = {}): WorkoutPlan {
  return {
    id: IDS.plan, trainer_id: IDS.trainer, trainee_id: IDS.trainee, title: "Strength block", notes: null,
    status: "draft", source: "manual", published_at: null, created_at: NOW, updated_at: NOW, ...overrides,
  };
}

export function makeDay(overrides: Partial<WorkoutDay> = {}): WorkoutDay {
  return {
    id: IDS.day, plan_id: IDS.plan, day_number: 1, title: "Day 1 / Monday", weekday: 1, focus: "Push",
    notes: null, ...overrides,
  };
}

export function makeWorkoutExercise(overrides: Partial<WorkoutExercise> = {}): WorkoutExercise {
  return {
    id: IDS.workoutExercise, day_id: IDS.day, exercise_id: IDS.exercise, position: 0, target_sets: 4,
    target_reps: "8-10", rest_seconds: 90, notes: null, ...overrides,
  };
}

export function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: IDS.session, trainee_id: IDS.trainee, trainer_id: IDS.trainer, plan_id: IDS.plan, day_id: IDS.day,
    started_at: NOW, completed_at: null, notes: null, ...overrides,
  };
}

export function makeLog(overrides: Partial<SessionLog> = {}): SessionLog {
  return {
    id: IDS.log, session_id: IDS.session, trainee_id: IDS.trainee, exercise_id: IDS.exercise,
    workout_exercise_id: IDS.workoutExercise, set_number: 1, weight_kg: 60, reps: 8, notes: null,
    logged_by: IDS.trainer, logged_at: NOW, ...overrides,
  };
}

export function makeBadge(overrides: Partial<Badge> = {}): Badge {
  return {
    id: IDS.badge, trainee_id: IDS.trainee, type: "personal_record", title: "New PR: Barbell Bench Press",
    description: "Lifted 65 kg, up from 60 kg.", metadata: {}, dedupe_key: "pr:x:y", awarded_at: NOW, ...overrides,
  };
}

export function makeNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: IDS.notification, user_id: IDS.trainer, type: "trainee_signup", title: "New trainee request",
    body: "New trainee Ana Trainee has signed up and requested to join your roster.",
    data: { link_id: IDS.link, trainee_id: IDS.trainee }, read_at: null, created_at: NOW, ...overrides,
  };
}
