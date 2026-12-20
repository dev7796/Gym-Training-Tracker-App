/**
 * Unit tests for src/lib/services/plans.ts.
 * Every write loads the plan by id AND the caller's own trainer id, then
 * re-checks the active roster link, so each gate is tested in both directions.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import {
  addDay,
  addWorkoutExercise,
  createPlan,
  deleteDay,
  deletePlan,
  getPlan,
  listPlans,
  listPlansFull,
  listPublishedPlans,
  publishPlan,
  removeWorkoutExercise,
  saveGeneratedPlan,
  unpublishPlan,
  updateDay,
  updatePlan,
  updateWorkoutExercise,
} from "@/lib/services/plans";
import {
  IDS,
  makeActor,
  makeDay,
  makeExercise,
  makeLink,
  makePlan,
  makeWorkoutExercise,
} from "../../helpers/fixtures";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** A plan row with one day holding one exercise, for the PLAN_WITH_DAYS reads. */
function makePlanFull(overrides: Record<string, unknown> = {}) {
  return {
    ...makePlan(),
    days: [
      {
        ...makeDay(),
        exercises: [{ ...makeWorkoutExercise(), exercise: makeExercise() }],
      },
    ],
    ...overrides,
  };
}

describe("listPlans", () => {
  it("returns the trainee's plans, newest first", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: [makePlan()] });
    const plans = await listPlans(actor, IDS.trainee);
    expect(plans).toHaveLength(1);
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["order", ["updated_at", { ascending: false }]]);
  });

  it("returns [] when there are none", async () => {
    const actor = makeActor();
    expect(await listPlans(actor, IDS.trainee)).toEqual([]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { error: { code: "42501", message: "rls" } });
    await expect(listPlans(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });
});

describe("getPlan", () => {
  it("sorts days by number and exercises by position", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", {
      data: {
        ...makePlan(),
        days: [
          {
            ...makeDay({ id: "d2", day_number: 2 }),
            exercises: [
              { ...makeWorkoutExercise({ id: "x2", position: 1 }), exercise: makeExercise() },
              { ...makeWorkoutExercise({ id: "x1", position: 0 }), exercise: makeExercise() },
            ],
          },
          { ...makeDay({ id: "d1", day_number: 1 }), exercises: [] },
        ],
      },
    });

    const plan = await getPlan(actor, IDS.plan);
    expect(plan.days.map((day) => day.day_number)).toEqual([1, 2]);
    expect(plan.days[1].exercises.map((exercise) => exercise.position)).toEqual([0, 1]);
  });

  it("tolerates missing day and exercise arrays", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: { ...makePlan(), days: [{ ...makeDay() }] } });
    const plan = await getPlan(actor, IDS.plan);
    expect(plan.days[0].exercises).toEqual([]);
  });

  it("tolerates a plan row with no days key at all", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() }); // no `days` property
    const plan = await getPlan(actor, IDS.plan);
    expect(plan.days).toEqual([]);
  });

  it("answers 404 for a plan the caller cannot see", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: null });
    await expect(getPlan(actor, IDS.plan)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(getPlan(actor, IDS.plan)).rejects.toMatchObject({ status: 500 });
  });
});

describe("listPlansFull / listPublishedPlans", () => {
  it("listPlansFull sorts and returns every plan", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: [makePlanFull()] });
    const plans = await listPlansFull(actor, IDS.trainee);
    expect(plans).toHaveLength(1);
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
  });

  it("listPlansFull returns [] and surfaces errors", async () => {
    const empty = makeActor();
    expect(await listPlansFull(empty, IDS.trainee)).toEqual([]);
    const err = makeActor();
    err.db.queue("workout_plans", { error: { code: "42501", message: "rls" } });
    await expect(listPlansFull(err, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });

  it("listPublishedPlans filters to published and sorts", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: [makePlanFull({ status: "published" })] });
    const plans = await listPublishedPlans(actor, IDS.trainee);
    expect(plans).toHaveLength(1);
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["eq", ["status", "published"]]);
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["order", ["published_at", { ascending: false }]]);
  });

  it("listPublishedPlans returns [] and surfaces errors", async () => {
    const empty = makeActor();
    expect(await listPublishedPlans(empty, IDS.trainee)).toEqual([]);
    const err = makeActor();
    err.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(listPublishedPlans(err, IDS.trainee)).rejects.toMatchObject({ status: 500 });
  });
});

describe("createPlan", () => {
  const input = { traineeId: IDS.trainee, title: "Block A", notes: "go" };

  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(createPlan(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("workout_plans")).toBe(0);
  });

  it("refuses a trainer with no active link, and never writes", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(createPlan(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("workout_plans")).toBe(0);
  });

  it("inserts a plan for the active trainer", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlan() });
    const plan = await createPlan(actor, input);
    expect(plan.id).toBe(IDS.plan);
    const inserted = actor.db.opsFor("workout_plans").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ trainer_id: IDS.trainer, trainee_id: IDS.trainee, title: "Block A", notes: "go" });
  });

  it("defaults notes to null and surfaces insert errors", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(createPlan(actor, { traineeId: IDS.trainee, title: "x" })).rejects.toMatchObject({ status: 500 });
    const inserted = actor.db.opsFor("workout_plans").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted.notes).toBeNull();
  });
});

describe("updatePlan", () => {
  const input = { planId: IDS.plan, title: "New", notes: "n" };

  it("refuses a trainer who does not own the plan (404)", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: null });
    await expect(updatePlan(actor, input)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses when the roster link is not active (403)", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(updatePlan(actor, input)).rejects.toMatchObject({ status: 403 });
  });

  it("updates for the owning, active trainer", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlan({ title: "New" }) });
    const plan = await updatePlan(actor, input);
    expect(plan.title).toBe("New");
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["update", [{ title: "New", notes: "n" }]]);
  });

  it("defaults notes to null when absent", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlan() });
    await updatePlan(actor, { planId: IDS.plan, title: "New" });
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["update", [{ title: "New", notes: null }]]);
  });

  it("surfaces an update error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(updatePlan(actor, input)).rejects.toMatchObject({ status: 500 });
  });

  it("surfaces a read error in loadOwnedPlan", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { error: { code: "42501", message: "rls" } });
    await expect(updatePlan(actor, input)).rejects.toMatchObject({ status: 403 });
  });
});

describe("deletePlan", () => {
  it("deletes without needing an active link, for the plan's own trainer", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("workout_plans", {});
    await deletePlan(actor, IDS.plan);
    expect(actor.db.countFor("trainer_trainee_links")).toBe(0); // no active-link check
    expect(actor.db.opsFor("workout_plans").filter(([method]) => method === "delete")).toHaveLength(1);
  });

  it("answers 404 for another trainer's plan", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: null });
    await expect(deletePlan(actor, IDS.plan)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(deletePlan(actor, IDS.plan)).rejects.toMatchObject({ status: 403 });
  });

  it("surfaces a delete error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(deletePlan(actor, IDS.plan)).rejects.toMatchObject({ status: 500 });
  });
});

describe("publishPlan", () => {
  it("refuses a plan with no exercise (400)", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() }); // loadOwnedPlan
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: { ...makePlan(), days: [{ ...makeDay(), exercises: [] }] } }); // getPlan
    await expect(publishPlan(actor, IDS.plan)).rejects.toMatchObject({ status: 400 });
  });

  it("publishes a plan that has at least one exercise", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlanFull() }); // getPlan: has an exercise
    actor.db.queue("workout_plans", { data: makePlan({ status: "published" }) }); // update
    const plan = await publishPlan(actor, IDS.plan);
    expect(plan.status).toBe("published");
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["update", [{ status: "published" }]]);
  });

  it("surfaces the update error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlanFull() });
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(publishPlan(actor, IDS.plan)).rejects.toMatchObject({ status: 500 });
  });
});

describe("unpublishPlan", () => {
  it("flips the plan back to draft", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan({ status: "published" }) });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlan({ status: "draft" }) });
    const plan = await unpublishPlan(actor, IDS.plan);
    expect(plan.status).toBe("draft");
    expect(actor.db.opsFor("workout_plans")).toContainEqual(["update", [{ status: "draft" }]]);
  });

  it("surfaces the update error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(unpublishPlan(actor, IDS.plan)).rejects.toMatchObject({ status: 500 });
  });
});

describe("addDay", () => {
  const input = { planId: IDS.plan, dayNumber: 1, title: "Day 1", weekday: 1, focus: "Push", notes: "n" };

  it("inserts a day for the owning trainer", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { data: makeDay() });
    const day = await addDay(actor, input);
    expect(day.id).toBe(IDS.day);
    const inserted = actor.db.opsFor("workout_days").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ plan_id: IDS.plan, day_number: 1, title: "Day 1", weekday: 1, focus: "Push" });
  });

  it("maps a unique violation (23505) to 409", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { error: { code: "23505", message: "dup" } });
    await expect(addDay(actor, input)).rejects.toMatchObject({ status: 409 });
  });

  it("defaults optional fields to null and surfaces other errors", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    await expect(addDay(actor, { planId: IDS.plan, dayNumber: 2, title: "D2" })).rejects.toMatchObject({ status: 500 });
    const inserted = actor.db.opsFor("workout_days").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ weekday: null, focus: null, notes: null });
  });

  it("refuses a trainer who does not own the plan", async () => {
    const actor = makeActor();
    actor.db.queue("workout_plans", { data: null });
    await expect(addDay(actor, input)).rejects.toMatchObject({ status: 404 });
    expect(actor.db.countFor("workout_days")).toBe(0);
  });
});

describe("updateDay", () => {
  const input = { dayId: IDS.day, title: "D1", weekday: 2, focus: "Pull", notes: "n" };

  it("updates a day the trainer owns", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: makeDay() }); // loadOwnedDay
    actor.db.queue("workout_plans", { data: makePlan() }); // loadOwnedPlan
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { data: makeDay({ title: "D1" }) }); // update
    const day = await updateDay(actor, input);
    expect(day.title).toBe("D1");
    expect(actor.db.opsFor("workout_days")).toContainEqual(["update", [{ title: "D1", weekday: 2, focus: "Pull", notes: "n" }]]);
  });

  it("defaults optional fields to null when absent", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { data: makeDay() });
    await updateDay(actor, { dayId: IDS.day, title: "Only title" });
    const updated = actor.db.opsFor("workout_days").find(([method]) => method === "update")![1][0] as Record<string, unknown>;
    expect(updated).toMatchObject({ weekday: null, focus: null, notes: null });
  });

  it("answers 404 when the day does not exist", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: null });
    await expect(updateDay(actor, input)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses when the day's plan belongs to another trainer (404)", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: null });
    await expect(updateDay(actor, input)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces a read error and an update error", async () => {
    const readErr = makeActor();
    readErr.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    await expect(updateDay(readErr, input)).rejects.toMatchObject({ status: 500 });

    const updateErr = makeActor();
    updateErr.db.queue("workout_days", { data: makeDay() });
    updateErr.db.queue("workout_plans", { data: makePlan() });
    updateErr.db.queue("trainer_trainee_links", { data: makeLink() });
    updateErr.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    await expect(updateDay(updateErr, input)).rejects.toMatchObject({ status: 500 });
  });
});

describe("deleteDay", () => {
  it("deletes a day the trainer owns", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", {});
    await deleteDay(actor, IDS.day);
    expect(actor.db.opsFor("workout_days").filter(([method]) => method === "delete")).toHaveLength(1);
  });

  it("surfaces a delete error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    await expect(deleteDay(actor, IDS.day)).rejects.toMatchObject({ status: 500 });
  });
});

describe("addWorkoutExercise", () => {
  const input = {
    dayId: IDS.day,
    exerciseId: IDS.exercise,
    targetSets: 4,
    targetReps: "8-10",
    restSeconds: 90,
    notes: "n",
  };

  /** Queue the loadOwnedDay chain + a usable exercise. */
  function queueGate(actor: ReturnType<typeof makeActor>) {
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [makeExercise()] });
  }

  it("uses the current count as the new position", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("workout_exercises", { count: 3 });
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise({ position: 3 }) });
    const exercise = await addWorkoutExercise(actor, input);
    expect(exercise.position).toBe(3);
    const inserted = actor.db.opsFor("workout_exercises").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ day_id: IDS.day, exercise_id: IDS.exercise, position: 3, target_sets: 4 });
  });

  it("treats a null count as position 0", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("workout_exercises", { count: null });
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise({ position: 0 }) });
    await addWorkoutExercise(actor, { dayId: IDS.day, exerciseId: IDS.exercise, targetSets: 4, targetReps: "8-10", restSeconds: 90 });
    const inserted = actor.db.opsFor("workout_exercises").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted.position).toBe(0);
    expect(inserted.notes).toBeNull(); // notes omitted -> null
  });

  it("refuses the 21st exercise (400)", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("workout_exercises", { count: 20 });
    await expect(addWorkoutExercise(actor, input)).rejects.toMatchObject({ status: 400 });
    expect(actor.db.opsFor("workout_exercises").some(([method]) => method === "insert")).toBe(false);
  });

  it("refuses an exercise the caller cannot see (400), before counting", async () => {
    const actor = makeActor();
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [] }); // foreign/private exercise not returned
    await expect(addWorkoutExercise(actor, input)).rejects.toMatchObject({ status: 400 });
    expect(actor.db.countFor("workout_exercises")).toBe(0);
  });

  it("surfaces a count error and an insert error", async () => {
    const countErr = makeActor();
    queueGate(countErr);
    countErr.db.queue("workout_exercises", { error: { code: "XX000", message: "boom" } });
    await expect(addWorkoutExercise(countErr, input)).rejects.toMatchObject({ status: 500 });

    const insertErr = makeActor();
    queueGate(insertErr);
    insertErr.db.queue("workout_exercises", { count: 1 });
    insertErr.db.queue("workout_exercises", { error: { code: "XX000", message: "boom" } });
    await expect(addWorkoutExercise(insertErr, input)).rejects.toMatchObject({ status: 500 });
  });
});

describe("updateWorkoutExercise", () => {
  const base = { id: IDS.workoutExercise, targetSets: 3, targetReps: "10", restSeconds: 60, notes: "n" };

  function queueGate(actor: ReturnType<typeof makeActor>) {
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise() }); // loadOwnedWorkoutExercise
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
  }

  it("updates without a position when none is given", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise() });
    await updateWorkoutExercise(actor, base);
    const updated = actor.db.opsFor("workout_exercises").find(([method]) => method === "update")![1][0] as Record<string, unknown>;
    expect(updated).not.toHaveProperty("position");
    expect(updated).toMatchObject({ target_sets: 3, target_reps: "10", rest_seconds: 60, notes: "n" });
  });

  it("includes a position when one is given", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise({ position: 5 }) });
    await updateWorkoutExercise(actor, { id: IDS.workoutExercise, targetSets: 3, targetReps: "10", restSeconds: 60, position: 5 });
    const updated = actor.db.opsFor("workout_exercises").find(([method]) => method === "update")![1][0] as Record<string, unknown>;
    expect(updated.position).toBe(5);
    expect(updated.notes).toBeNull(); // notes omitted -> null
  });

  it("answers 404 when the workout exercise is missing", async () => {
    const actor = makeActor();
    actor.db.queue("workout_exercises", { data: null });
    await expect(updateWorkoutExercise(actor, base)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces read and update errors", async () => {
    const readErr = makeActor();
    readErr.db.queue("workout_exercises", { error: { code: "XX000", message: "boom" } });
    await expect(updateWorkoutExercise(readErr, base)).rejects.toMatchObject({ status: 500 });

    const updateErr = makeActor();
    queueGate(updateErr);
    updateErr.db.queue("workout_exercises", { error: { code: "XX000", message: "boom" } });
    await expect(updateWorkoutExercise(updateErr, base)).rejects.toMatchObject({ status: 500 });
  });
});

describe("removeWorkoutExercise", () => {
  it("deletes a workout exercise the trainer owns", async () => {
    const actor = makeActor();
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise() });
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_exercises", {});
    await removeWorkoutExercise(actor, IDS.workoutExercise);
    expect(actor.db.opsFor("workout_exercises").filter(([method]) => method === "delete")).toHaveLength(1);
  });

  it("surfaces a delete error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_exercises", { data: makeWorkoutExercise() });
    actor.db.queue("workout_days", { data: makeDay() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_exercises", { error: { code: "XX000", message: "boom" } });
    await expect(removeWorkoutExercise(actor, IDS.workoutExercise)).rejects.toMatchObject({ status: 500 });
  });
});

describe("saveGeneratedPlan", () => {
  const dayWithExercise = {
    dayNumber: 1,
    title: "Day 1",
    focus: "Push",
    exercises: [{ exerciseId: IDS.exercise, targetSets: 3, targetReps: "10", restSeconds: 60 }], // notes omitted -> null
  };
  const input = { traineeId: IDS.trainee, title: "AI plan", source: "ai" as const, days: [dayWithExercise] };

  it("refuses a trainer with no active link, before any write", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(saveGeneratedPlan(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("workout_plans")).toBe(0);
  });

  it("refuses duplicate day numbers (400)", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    const dup = {
      traineeId: IDS.trainee,
      title: "AI",
      source: "ai" as const,
      days: [
        { dayNumber: 1, title: "A", exercises: [] },
        { dayNumber: 1, title: "B", exercises: [] },
      ],
    };
    await expect(saveGeneratedPlan(actor, dup)).rejects.toMatchObject({ status: 400 });
    expect(actor.db.countFor("workout_plans")).toBe(0);
  });

  it("refuses an exercise the caller cannot use (400)", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [] }); // id not usable
    await expect(saveGeneratedPlan(actor, input)).rejects.toMatchObject({ status: 400 });
    expect(actor.db.countFor("workout_plans")).toBe(0);
  });

  it("always inserts status 'draft' and writes days and exercises", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("workout_days", { data: [{ id: IDS.day, day_number: 1 }] });
    actor.db.queue("workout_exercises", {});
    const plan = await saveGeneratedPlan(actor, input);
    expect(plan.id).toBe(IDS.plan);
    const inserted = actor.db.opsFor("workout_plans").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ status: "draft", source: "ai", trainer_id: IDS.trainer });
    const row = actor.db.opsFor("workout_exercises").find(([method]) => method === "insert")![1][0] as Record<string, unknown>[];
    expect(row[0]).toMatchObject({ day_id: IDS.day, exercise_id: IDS.exercise, position: 0, notes: null });
  });

  it("skips the exercises insert when there are none", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("workout_days", { data: null }); // null, not []: exercises the ?? [] fallback
    await saveGeneratedPlan(actor, {
      traineeId: IDS.trainee,
      title: "AI",
      source: "ai",
      days: [{ dayNumber: 1, title: "A", exercises: [] }],
    });
    expect(actor.db.countFor("workout_exercises")).toBe(0);
  });

  it("deletes the plan header when the days insert fails", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    actor.db.queue("workout_plans", {}); // the rollback delete
    await expect(saveGeneratedPlan(actor, input)).rejects.toBeInstanceOf(AppError);
    expect(actor.db.opsFor("workout_plans").filter(([method]) => method === "delete")).toHaveLength(1);
  });

  it("deletes the plan header when the exercises insert fails", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("workout_plans", { data: makePlan() });
    actor.db.queue("workout_days", { data: [{ id: IDS.day, day_number: 1 }] });
    actor.db.queue("workout_exercises", { error: { code: "XX000", message: "boom" } });
    actor.db.queue("workout_plans", {});
    await expect(saveGeneratedPlan(actor, input)).rejects.toBeInstanceOf(AppError);
    expect(actor.db.opsFor("workout_plans").filter(([method]) => method === "delete")).toHaveLength(1);
  });

  it("surfaces a plan-header insert error", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("workout_plans", { error: { code: "XX000", message: "boom" } });
    await expect(saveGeneratedPlan(actor, input)).rejects.toMatchObject({ status: 500 });
  });
});
