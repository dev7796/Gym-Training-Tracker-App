/**
 * Zod schemas for every input that crosses the network.
 * Server actions and API routes parse with these BEFORE touching the
 * database. The database has its own CHECK constraints as a second net.
 *
 * Numbers arrive in the user's unit (kg or lb, cm or in). The services
 * convert to metric and the *Metric schemas below check the real ranges.
 */
import { z } from "zod";
import { MUSCLE_CATEGORIES } from "./types";

// ---- small building blocks ---------------------------------------------

const emptyToUndefined = (value: unknown) =>
  value === "" || value === null || (typeof value === "number" && Number.isNaN(value)) ? undefined : value;

/** Optional free text: trims, turns "" into undefined, caps the length. */
const optionalText = (max: number) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max, `Keep this under ${max} characters.`).optional());

/** Optional number from a form field. "" means "not provided". */
const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (value) => {
      const cleaned = emptyToUndefined(value);
      return typeof cleaned === "string" ? Number(cleaned) : cleaned;
    },
    z.number("Enter a number.").min(min, `Must be at least ${min}.`).max(max, `Must be at most ${max}.`).optional(),
  );

export const idSchema = z.uuid("Invalid id.");
export const unitSystemSchema = z.enum(["metric", "imperial"]);
export const categorySchema = z.enum(MUSCLE_CATEGORIES);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "Use 3-30 letters, numbers or underscores.");

// ---- auth ----------------------------------------------------------------

export const signupSchema = z.object({
  role: z.enum(["trainer", "trainee"], "Choose trainer or trainee."),
  fullName: z.string().trim().min(1, "Enter your name.").max(80),
  username: usernameSchema,
  email: z.email("Enter a valid email.").max(254),
  // bcrypt (used by Supabase Auth) ignores everything past 72 bytes.
  password: z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters."),
  /** Trainee only: picked from the public directory. */
  trainerId: z.preprocess(emptyToUndefined, idSchema.optional()),
  /** Trainee only: a trainer's invite code or username. */
  trainerCode: optionalText(40),
  captchaToken: optionalText(2048),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.email("Enter a valid email.").max(254),
  password: z.string().min(1, "Enter your password.").max(72),
  captchaToken: optionalText(2048),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const passwordResetRequestSchema = z.object({
  email: z.email("Enter a valid email.").max(254),
  captchaToken: optionalText(2048),
});

export const newPasswordSchema = z.object({
  password: z.string().min(8, "Use at least 8 characters.").max(72, "Use at most 72 characters."),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name.").max(80),
  bio: optionalText(500),
  specialties: optionalText(200),
  isPublic: z.boolean().optional(),
  unitSystem: unitSystemSchema.optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

// ---- roster ----------------------------------------------------------------

export const linkDecisionSchema = z.object({
  linkId: idSchema,
  decision: z.enum(["active", "declined", "archived"]),
});
export type LinkDecisionInput = z.infer<typeof linkDecisionSchema>;

export const requestTrainerSchema = z
  .object({
    trainerId: z.preprocess(emptyToUndefined, idSchema.optional()),
    code: optionalText(40),
  })
  .refine((value) => value.trainerId || value.code, "Pick a trainer or enter an invite code.");
export type RequestTrainerInput = z.infer<typeof requestTrainerSchema>;

export const trainerSearchSchema = z.object({
  q: z.string().trim().max(60).default(""),
});

// ---- trainee baseline + measurements ---------------------------------------

/** Values in the user's unit. Converted in services/measurements.ts. */
export const traineeDetailsSchema = z.object({
  traineeId: idSchema,
  unitSystem: unitSystemSchema,
  height: optionalNumber(1, 300),
  targetWeight: optionalNumber(1, 900),
  fitnessGoals: optionalText(2000),
  injuryNotes: optionalText(2000),
  equipmentNotes: optionalText(2000),
});
export type TraineeDetailsInput = z.infer<typeof traineeDetailsSchema>;

export const measurementSchema = z
  .object({
    traineeId: idSchema,
    unitSystem: unitSystemSchema,
    measuredAt: z.preprocess(emptyToUndefined, z.iso.datetime({ offset: true }).optional()),
    weight: optionalNumber(1, 900),
    bodyFatPct: optionalNumber(2, 70),
    chest: optionalNumber(1, 300),
    waist: optionalNumber(1, 300),
    hips: optionalNumber(1, 300),
    arms: optionalNumber(1, 300),
    thighs: optionalNumber(1, 300),
    notes: optionalText(1000),
  })
  .refine(
    (value) =>
      [value.weight, value.bodyFatPct, value.chest, value.waist, value.hips, value.arms, value.thighs].some(
        (entry) => entry !== undefined,
      ),
    { message: "Enter at least one measurement.", path: ["weight"] },
  )
  .refine((value) => !value.measuredAt || new Date(value.measuredAt).getTime() <= Date.now() + 86_400_000, {
    message: "The date cannot be in the future.",
    path: ["measuredAt"],
  });
export type MeasurementInput = z.infer<typeof measurementSchema>;

/** Real ranges, checked after conversion to metric. Mirrors the SQL CHECKs. */
export const measurementMetricSchema = z.object({
  weight_kg: z.number().min(20, "Weight looks too low.").max(400, "Weight looks too high.").nullable(),
  body_fat_pct: z.number().min(2).max(70).nullable(),
  chest_cm: z.number().min(10).max(300).nullable(),
  waist_cm: z.number().min(10).max(300).nullable(),
  hips_cm: z.number().min(10).max(300).nullable(),
  arms_cm: z.number().min(10).max(300).nullable(),
  thighs_cm: z.number().min(10).max(300).nullable(),
});

export const detailsMetricSchema = z.object({
  height_cm: z.number().min(50, "Height looks too low.").max(260, "Height looks too high.").nullable(),
  target_weight_kg: z.number().min(20).max(400).nullable(),
});

// ---- exercise library --------------------------------------------------------

export const exerciseSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(80),
  category: categorySchema,
  targetMuscles: z.array(z.string().trim().min(1).max(30)).max(8).default([]),
  equipment: optionalText(60),
  formCues: z.array(z.string().trim().min(1).max(240)).max(6).default([]),
  imageUrl: z.preprocess(
    emptyToUndefined,
    z.url({ protocol: /^https$/, error: "Use an https:// link." }).max(500).optional(),
  ),
});
export type ExerciseInput = z.infer<typeof exerciseSchema>;

export const exerciseUpdateSchema = exerciseSchema.extend({ id: idSchema });

export const exerciseQuerySchema = z.object({
  category: z.preprocess(emptyToUndefined, categorySchema.optional()),
  q: z.string().trim().max(60).default(""),
});

// ---- workout plans -------------------------------------------------------------

const repsSchema = z
  .string()
  .trim()
  .min(1, "Enter reps.")
  .max(20)
  .regex(/^[0-9A-Za-z \-–x×/.,:]+$/, 'Use something like "10", "8-12" or "30 sec".');

export const planCreateSchema = z.object({
  traineeId: idSchema,
  title: z.string().trim().min(1, "Give the plan a name.").max(120),
  notes: optionalText(2000),
});
export type PlanCreateInput = z.infer<typeof planCreateSchema>;

export const planUpdateSchema = z.object({
  planId: idSchema,
  title: z.string().trim().min(1, "Give the plan a name.").max(120),
  notes: optionalText(2000),
});
export type PlanUpdateInput = z.infer<typeof planUpdateSchema>;

export const dayCreateSchema = z.object({
  planId: idSchema,
  dayNumber: z.number().int().min(1).max(14),
  title: z.string().trim().min(1, "Name the day.").max(80),
  weekday: z.preprocess(emptyToUndefined, z.number().int().min(0).max(6).optional()),
  focus: optionalText(120),
  notes: optionalText(1000),
});
export type DayCreateInput = z.infer<typeof dayCreateSchema>;

export const dayUpdateSchema = dayCreateSchema.omit({ planId: true, dayNumber: true }).extend({ dayId: idSchema });
export type DayUpdateInput = z.infer<typeof dayUpdateSchema>;

export const workoutExerciseCreateSchema = z.object({
  dayId: idSchema,
  exerciseId: idSchema,
  targetSets: z.number().int().min(1).max(20).default(3),
  targetReps: repsSchema.default("10"),
  restSeconds: z.number().int().min(0).max(900).default(60),
  notes: optionalText(500),
});
export type WorkoutExerciseCreateInput = z.infer<typeof workoutExerciseCreateSchema>;

export const workoutExerciseUpdateSchema = z.object({
  id: idSchema,
  targetSets: z.number().int().min(1).max(20),
  targetReps: repsSchema,
  restSeconds: z.number().int().min(0).max(900),
  notes: optionalText(500),
  position: z.number().int().min(0).max(100).optional(),
});
export type WorkoutExerciseUpdateInput = z.infer<typeof workoutExerciseUpdateSchema>;

// ---- live sessions ---------------------------------------------------------------

export const sessionStartSchema = z.object({
  traineeId: idSchema,
  dayId: z.preprocess(emptyToUndefined, idSchema.optional()),
});
export type SessionStartInput = z.infer<typeof sessionStartSchema>;

export const logSetSchema = z.object({
  sessionId: idSchema,
  exerciseId: idSchema,
  workoutExerciseId: z.preprocess(emptyToUndefined, idSchema.optional()),
  setNumber: z.number().int().min(1).max(50),
  /** In `unit`. 0 means bodyweight. */
  weight: z.number("Enter the weight.").min(0, "Weight cannot be negative.").max(2200),
  unit: z.enum(["kg", "lb"]),
  reps: z.number("Enter the reps.").int().min(0).max(500),
  notes: optionalText(500),
});
export type LogSetInput = z.infer<typeof logSetSchema>;

export const sessionCompleteSchema = z.object({
  sessionId: idSchema,
  notes: optionalText(1000),
});

// ---- AI plan generator --------------------------------------------------------------

export const aiGenerateSchema = z.object({
  traineeId: idSchema,
  daysPerWeek: z.number().int().min(1).max(7),
  sessionMinutes: z.number().int().min(20).max(120).default(60),
  experience: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  focus: optionalText(200),
  captchaToken: optionalText(2048),
});
export type AiGenerateInput = z.infer<typeof aiGenerateSchema>;

/** What the model must return. Anything else is rejected. */
export const aiPlanSchema = z.object({
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(800).default(""),
  days: z
    .array(
      z.object({
        day_number: z.number().int().min(1).max(7),
        title: z.string().trim().min(1).max(80),
        focus: z.string().trim().max(120).default(""),
        exercises: z
          .array(
            z.object({
              exercise_name: z.string().trim().min(1).max(80),
              sets: z.number().int().min(1).max(10),
              reps: z.string().trim().min(1).max(20),
              rest_seconds: z.number().int().min(0).max(600),
              notes: z.string().trim().max(300).default(""),
            }),
          )
          .min(1)
          .max(12),
      }),
    )
    .min(1)
    .max(7),
});
export type AiPlan = z.infer<typeof aiPlanSchema>;

/** The plan the trainer reviewed and edited, ready to save as a draft. */
export const saveGeneratedPlanSchema = z.object({
  traineeId: idSchema,
  title: z.string().trim().min(1, "Give the plan a name.").max(120),
  notes: optionalText(2000),
  source: z.enum(["manual", "ai"]).default("ai"),
  days: z
    .array(
      z.object({
        dayNumber: z.number().int().min(1).max(14),
        title: z.string().trim().min(1).max(80),
        focus: optionalText(120),
        exercises: z
          .array(
            z.object({
              exerciseId: idSchema,
              targetSets: z.number().int().min(1).max(20),
              targetReps: repsSchema,
              restSeconds: z.number().int().min(0).max(900),
              notes: optionalText(500),
            }),
          )
          .max(20),
      }),
    )
    .min(1, "Add at least one day.")
    .max(14),
});
export type SaveGeneratedPlanInput = z.infer<typeof saveGeneratedPlanSchema>;
