/**
 * Row shapes for the tables in supabase/schema.sql.
 * Everything is metric in the database (kg, cm). Convert with lib/units.ts.
 */

export type UserRole = "trainer" | "trainee";
export type LinkStatus = "pending" | "active" | "declined" | "archived";
export type PlanStatus = "draft" | "published";
export type UnitSystem = "metric" | "imperial";
export type BadgeType = "personal_record" | "weight_loss" | "body_fat" | "streak";
export type NotificationType =
  | "trainee_signup"
  | "link_approved"
  | "link_declined"
  | "plan_published"
  | "measurement_due"
  | "badge_awarded";

export const MUSCLE_CATEGORIES = ["chest", "arms", "legs", "back", "shoulders", "core", "cardio"] as const;
export type MuscleCategory = (typeof MUSCLE_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<MuscleCategory, string> = {
  chest: "Chest",
  arms: "Arms (Biceps/Triceps)",
  legs: "Legs",
  back: "Back",
  shoulders: "Shoulders",
  core: "Core",
  cardio: "Cardio",
};

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  username: string;
  invite_code: string | null;
  bio: string | null;
  specialties: string | null;
  avatar_url: string | null;
  is_public: boolean;
  unit_system: UnitSystem;
  created_at: string;
  updated_at: string;
}

/** What the public trainer directory returns. No email, no invite code. */
export interface PublicTrainer {
  id: string;
  full_name: string;
  username: string;
  bio: string | null;
  specialties: string | null;
  avatar_url: string | null;
}

export interface TrainerTraineeLink {
  id: string;
  trainer_id: string;
  trainee_id: string;
  status: LinkStatus;
  requested_at: string;
  responded_at: string | null;
}

export interface TraineeDetails {
  trainee_id: string;
  height_cm: number | null;
  target_weight_kg: number | null;
  fitness_goals: string | null;
  injury_notes: string | null;
  equipment_notes: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface Measurement {
  id: string;
  trainee_id: string;
  recorded_by: string | null;
  measured_at: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hips_cm: number | null;
  arms_cm: number | null;
  thighs_cm: number | null;
  notes: string | null;
  created_at: string;
}

export interface Exercise {
  id: string;
  name: string;
  category: MuscleCategory;
  target_muscles: string[];
  equipment: string | null;
  form_cues: string[];
  image_url: string | null;
  is_global: boolean;
  created_by: string | null;
  created_at: string;
}

export interface WorkoutPlan {
  id: string;
  trainer_id: string;
  trainee_id: string;
  title: string;
  notes: string | null;
  status: PlanStatus;
  source: "manual" | "ai";
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkoutDay {
  id: string;
  plan_id: string;
  day_number: number;
  title: string;
  weekday: number | null;
  focus: string | null;
  notes: string | null;
}

export interface WorkoutExercise {
  id: string;
  day_id: string;
  exercise_id: string;
  position: number;
  target_sets: number;
  target_reps: string;
  rest_seconds: number;
  notes: string | null;
}

export interface WorkoutSession {
  id: string;
  trainee_id: string;
  trainer_id: string;
  plan_id: string | null;
  day_id: string | null;
  started_at: string;
  completed_at: string | null;
  notes: string | null;
}

export interface SessionLog {
  id: string;
  session_id: string;
  trainee_id: string;
  exercise_id: string;
  workout_exercise_id: string | null;
  set_number: number;
  weight_kg: number;
  reps: number;
  notes: string | null;
  logged_by: string | null;
  logged_at: string;
}

export interface Badge {
  id: string;
  trainee_id: string;
  type: BadgeType;
  title: string;
  description: string | null;
  metadata: Record<string, unknown>;
  dedupe_key: string;
  awarded_at: string;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

// ---- Shapes the services return to the UI -----------------------------

export interface WorkoutExerciseWithExercise extends WorkoutExercise {
  exercise: Exercise;
}

export interface WorkoutDayWithExercises extends WorkoutDay {
  exercises: WorkoutExerciseWithExercise[];
}

export interface WorkoutPlanFull extends WorkoutPlan {
  days: WorkoutDayWithExercises[];
}

/** One row of the trainer's roster. */
export interface RosterEntry {
  link: TrainerTraineeLink;
  trainee: Pick<Profile, "id" | "full_name" | "username" | "avatar_url" | "unit_system">;
  last_measured_at: string | null;
  /** Whole days since the last measurement (or since joining). */
  days_since_measurement: number;
  /** True once 14 days have passed. Drives the reminder banner. */
  measurement_due: boolean;
}

/** Best and most recent lift for one exercise. Shown next to the log inputs. */
export interface ExerciseHistory {
  exercise_id: string;
  best_weight_kg: number;
  last_weight_kg: number;
  last_reps: number;
  last_logged_at: string;
}

/** The result every server action returns. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export const MEASUREMENT_INTERVAL_DAYS = 14;
