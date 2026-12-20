import { describe, expect, it } from "vitest";
import {
  aiPlanSchema,
  exerciseSchema,
  logSetSchema,
  measurementMetricSchema,
  measurementSchema,
  requestTrainerSchema,
  saveGeneratedPlanSchema,
  signupSchema,
  workoutExerciseCreateSchema,
} from "@/lib/validation";

const ID = "3f2b1c9e-8a47-4d1b-9c55-0e6f7a8b9c0d";

describe("signupSchema", () => {
  const base = { role: "trainee", fullName: "Ana", username: "ana_1", email: "ana@example.com", password: "password1" };

  it("accepts a normal trainee and lowercases the username", () => {
    const parsed = signupSchema.parse({ ...base, username: "Ana_1" });
    expect(parsed.username).toBe("ana_1");
    expect(parsed.trainerId).toBeUndefined();
  });

  it("only allows the two public roles", () => {
    expect(signupSchema.safeParse({ ...base, role: "admin" }).success).toBe(false);
  });

  it("rejects bad usernames, emails and short or oversized passwords", () => {
    expect(signupSchema.safeParse({ ...base, username: "a b" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, username: "ab" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, email: "not-an-email" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, password: "x".repeat(73) }).success).toBe(false);
  });

  it("requires trainerId to be a uuid and treats an empty string as not given", () => {
    expect(signupSchema.safeParse({ ...base, trainerId: "1 or 1=1" }).success).toBe(false);
    expect(signupSchema.parse({ ...base, trainerId: "" }).trainerId).toBeUndefined();
    expect(signupSchema.parse({ ...base, trainerId: ID }).trainerId).toBe(ID);
  });
});

describe("measurementSchema", () => {
  const base = { traineeId: ID, unitSystem: "metric" };

  it("needs at least one value", () => {
    expect(measurementSchema.safeParse(base).success).toBe(false);
    expect(measurementSchema.safeParse({ ...base, weight: "" }).success).toBe(false);
  });

  it("reads numbers typed into form fields", () => {
    const parsed = measurementSchema.parse({ ...base, weight: "82.5", waist: 90, chest: "" });
    expect(parsed.weight).toBe(82.5);
    expect(parsed.waist).toBe(90);
    expect(parsed.chest).toBeUndefined();
  });

  it("rejects text, negative numbers and future dates", () => {
    expect(measurementSchema.safeParse({ ...base, weight: "heavy" }).success).toBe(false);
    expect(measurementSchema.safeParse({ ...base, weight: -5 }).success).toBe(false);
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();
    expect(measurementSchema.safeParse({ ...base, weight: 80, measuredAt: nextWeek }).success).toBe(false);
  });

  it("checks the real metric ranges after unit conversion", () => {
    const ok = { weight_kg: 80, body_fat_pct: null, chest_cm: null, waist_cm: null, hips_cm: null, arms_cm: null, thighs_cm: null };
    expect(measurementMetricSchema.safeParse(ok).success).toBe(true);
    expect(measurementMetricSchema.safeParse({ ...ok, weight_kg: 5 }).success).toBe(false);
    expect(measurementMetricSchema.safeParse({ ...ok, weight_kg: 401 }).success).toBe(false);
    expect(measurementMetricSchema.safeParse({ ...ok, body_fat_pct: 90 }).success).toBe(false);
  });
});

describe("exerciseSchema", () => {
  it("accepts only https picture links", () => {
    const base = { name: "Sled Push", category: "legs" };
    expect(exerciseSchema.safeParse({ ...base, imageUrl: "https://example.com/a.jpg" }).success).toBe(true);
    expect(exerciseSchema.safeParse({ ...base, imageUrl: "http://example.com/a.jpg" }).success).toBe(false);
    expect(exerciseSchema.safeParse({ ...base, imageUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(exerciseSchema.parse({ ...base, imageUrl: "" }).imageUrl).toBeUndefined();
  });

  it("only allows the seven muscle groups", () => {
    expect(exerciseSchema.safeParse({ name: "Neck Roll", category: "neck" }).success).toBe(false);
  });
});

describe("workout and session schemas", () => {
  it("fills in sensible defaults for a new plan exercise", () => {
    const parsed = workoutExerciseCreateSchema.parse({ dayId: ID, exerciseId: ID });
    expect(parsed).toMatchObject({ targetSets: 3, targetReps: "10", restSeconds: 60 });
  });

  it("accepts common rep formats and rejects markup", () => {
    for (const reps of ["10", "8-12", "30 sec", "AMRAP", "5x5", "1:00"]) {
      expect(workoutExerciseCreateSchema.safeParse({ dayId: ID, exerciseId: ID, targetReps: reps }).success).toBe(true);
    }
    expect(
      workoutExerciseCreateSchema.safeParse({ dayId: ID, exerciseId: ID, targetReps: "<b>10</b>" }).success,
    ).toBe(false);
  });

  it("refuses negative weight and impossible reps on a logged set", () => {
    const base = { sessionId: ID, exerciseId: ID, setNumber: 1, weight: 60, unit: "kg", reps: 8 };
    expect(logSetSchema.safeParse(base).success).toBe(true);
    expect(logSetSchema.safeParse({ ...base, weight: -1 }).success).toBe(false);
    expect(logSetSchema.safeParse({ ...base, reps: 501 }).success).toBe(false);
    expect(logSetSchema.safeParse({ ...base, unit: "stone" }).success).toBe(false);
  });

  it("needs a trainer id or a code to request a trainer", () => {
    expect(requestTrainerSchema.safeParse({}).success).toBe(false);
    expect(requestTrainerSchema.safeParse({ code: "ABCD1234" }).success).toBe(true);
    expect(requestTrainerSchema.safeParse({ trainerId: ID }).success).toBe(true);
  });
});

describe("AI plan schemas", () => {
  const day = {
    day_number: 1,
    title: "Day 1 / Push",
    exercises: [{ exercise_name: "Barbell Bench Press", sets: 4, reps: "8-10", rest_seconds: 90 }],
  };

  it("accepts a well-formed model answer and fills optional text", () => {
    const parsed = aiPlanSchema.parse({ title: "Strength", days: [day] });
    expect(parsed.summary).toBe("");
    expect(parsed.days[0].exercises[0].notes).toBe("");
  });

  it("rejects an answer with no days, too many days, or silly volume", () => {
    expect(aiPlanSchema.safeParse({ title: "x", days: [] }).success).toBe(false);
    expect(aiPlanSchema.safeParse({ title: "x", days: Array(8).fill(day) }).success).toBe(false);
    const heavy = { ...day, exercises: [{ ...day.exercises[0], sets: 99 }] };
    expect(aiPlanSchema.safeParse({ title: "x", days: [heavy] }).success).toBe(false);
  });

  it("always saves a generated plan with library ids, never names", () => {
    const ok = {
      traineeId: ID,
      title: "Strength",
      days: [{ dayNumber: 1, title: "Day 1", exercises: [{ exerciseId: ID, targetSets: 3, targetReps: "10", restSeconds: 60 }] }],
    };
    expect(saveGeneratedPlanSchema.parse(ok).source).toBe("ai");
    const bad = structuredClone(ok);
    bad.days[0].exercises[0].exerciseId = "Barbell Bench Press";
    expect(saveGeneratedPlanSchema.safeParse(bad).success).toBe(false);
  });
});
