/**
 * Unit tests for src/lib/services/ai-plan.ts.
 * The model is mocked: the point is that only de-identified facts reach it,
 * and only for an active trainer of the trainee.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeDetails, makeExercise, makeLink, makeMeasurement } from "../../helpers/fixtures";

const { generatePlan } = vi.hoisted(() => ({ generatePlan: vi.fn() }));
vi.mock("@/lib/ai/plan-generator", () => ({ generatePlan }));

const { generatePlanForTrainee } = await import("@/lib/services/ai-plan");

const SENTINEL_PLAN = { title: "Plan", summary: "", days: [] };
const input = { traineeId: IDS.trainee, daysPerWeek: 3, sessionMinutes: 60, experience: "beginner" as const, focus: "strength" };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  generatePlan.mockResolvedValue(SENTINEL_PLAN);
});

describe("generatePlanForTrainee", () => {
  it("refuses a trainer with no active link, before calling the model", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(generatePlanForTrainee(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(generatePlan).not.toHaveBeenCalled();
  });

  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(generatePlanForTrainee(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(generatePlan).not.toHaveBeenCalled();
  });

  it("passes only de-identified facts and the exercise library to the model", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("trainee_details", {
      data: makeDetails({ height_cm: 180, target_weight_kg: 75, fitness_goals: "Lose fat", injury_notes: "Left knee", equipment_notes: "Dumbbells" }),
    });
    actor.db.queue("measurements", { data: makeMeasurement({ weight_kg: 82, body_fat_pct: 20 }) });
    actor.db.queue("exercises", { data: [makeExercise()] });

    const plan = await generatePlanForTrainee(actor, input);
    expect(plan).toBe(SENTINEL_PLAN);

    const [context, exercises] = generatePlan.mock.calls[0];
    expect(context).toEqual({
      heightCm: 180,
      weightKg: 82,
      bodyFatPct: 20,
      targetWeightKg: 75,
      goals: "Lose fat",
      injuries: "Left knee",
      equipment: "Dumbbells",
      daysPerWeek: 3,
      sessionMinutes: 60,
      experience: "beginner",
      focus: "strength",
    });
    // No identifying fields may leave the server.
    expect(context).not.toHaveProperty("name");
    expect(context).not.toHaveProperty("full_name");
    expect(context).not.toHaveProperty("email");
    expect(context).not.toHaveProperty("id");
    expect(context).not.toHaveProperty("traineeId");
    expect(exercises).toHaveLength(1);
  });

  it("sends nulls when details and the latest measurement are missing", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("trainee_details", { data: null });
    actor.db.queue("measurements", { data: null });
    actor.db.queue("exercises", { data: [makeExercise()] });

    await generatePlanForTrainee(actor, { traineeId: IDS.trainee, daysPerWeek: 4, sessionMinutes: 45, experience: "advanced" });
    const [context] = generatePlan.mock.calls[0];
    expect(context).toMatchObject({
      heightCm: null,
      weightKg: null,
      bodyFatPct: null,
      targetWeightKg: null,
      goals: null,
      injuries: null,
      equipment: null,
    });
    expect(context.focus).toBeUndefined(); // focus is passed through as-is
  });

  it("surfaces a details read error and a measurement read error", async () => {
    const detailsErr = makeActor();
    detailsErr.db.queue("trainer_trainee_links", { data: makeLink() });
    detailsErr.db.queue("trainee_details", { error: { code: "XX000", message: "boom" } });
    detailsErr.db.queue("measurements", { data: null });
    detailsErr.db.queue("exercises", { data: [makeExercise()] });
    await expect(generatePlanForTrainee(detailsErr, input)).rejects.toMatchObject({ status: 500 });

    const measurementErr = makeActor();
    measurementErr.db.queue("trainer_trainee_links", { data: makeLink() });
    measurementErr.db.queue("trainee_details", { data: null });
    measurementErr.db.queue("measurements", { error: { code: "XX000", message: "boom" } });
    measurementErr.db.queue("exercises", { data: [makeExercise()] });
    await expect(generatePlanForTrainee(measurementErr, input)).rejects.toMatchObject({ status: 500 });
  });
});
