// Covers src/lib/ai/plan-generator.ts: the error ladder (503/400/429/502), the request
// shape sent to Gemini (mime type, enum-pinned schema, system instruction), the optional
// base URL, the happy path, and the non-Zod re-throw from mapping.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeExercise } from "../../helpers/fixtures";
import type { PlanContext } from "@/lib/ai/plan-utils";
import { SYSTEM_INSTRUCTION } from "@/lib/ai/plan-utils";

const genai = vi.hoisted(() => ({ ctor: vi.fn(), generate: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: vi.fn(function (this: Record<string, unknown>, opts: unknown) {
    genai.ctor(opts);
    this.models = { generateContent: genai.generate };
  }),
}));

const env = vi.hoisted(() => ({ keyThrows: false, baseUrl: undefined as string | undefined, model: "gemini-2.5-flash" }));
vi.mock("@/lib/env.server", () => ({
  serverEnv: {
    get geminiApiKey() {
      if (env.keyThrows) throw new Error("missing");
      return "key-123";
    },
    get geminiBaseUrl() {
      return env.baseUrl;
    },
    get geminiModel() {
      return env.model;
    },
  },
}));

vi.mock("@/lib/ai/plan-utils", async (orig) => {
  const actual = await orig<typeof import("@/lib/ai/plan-utils")>();
  return { ...actual, mapPlanToLibrary: vi.fn(actual.mapPlanToLibrary) };
});

import { generatePlan } from "@/lib/ai/plan-generator";
import { mapPlanToLibrary } from "@/lib/ai/plan-utils";

const mapMock = vi.mocked(mapPlanToLibrary);
let realMap: typeof import("@/lib/ai/plan-utils").mapPlanToLibrary;

const EX = [
  makeExercise({ id: "11111111-1111-4111-8111-111111111111", name: "Barbell Bench Press", category: "chest" }),
  makeExercise({ id: "22222222-2222-4222-8222-222222222222", name: "Barbell Squat", category: "legs" }),
];

const context: PlanContext = {
  heightCm: 175, weightKg: 82, bodyFatPct: 20, targetWeightKg: 76, goals: "Build strength",
  injuries: null, equipment: null, daysPerWeek: 2, sessionMinutes: 60, experience: "intermediate",
};

const planText = (name: string) =>
  JSON.stringify({
    title: "Strength block",
    summary: "Two sentences.",
    days: [{ day_number: 1, title: "Day 1", focus: "Push", exercises: [{ exercise_name: name, sets: 4, reps: "8-10", rest_seconds: 90 }] }],
  });

beforeEach(async () => {
  env.keyThrows = false;
  env.baseUrl = undefined;
  env.model = "gemini-2.5-flash";
  genai.ctor.mockReset();
  genai.generate.mockReset();
  realMap ??= (await vi.importActual<typeof import("@/lib/ai/plan-utils")>("@/lib/ai/plan-utils")).mapPlanToLibrary;
  mapMock.mockImplementation(realMap);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("generatePlan error ladder", () => {
  it("rejects with 400 when the exercise library is empty, before calling the model", async () => {
    await expect(generatePlan(context, [])).rejects.toMatchObject({ status: 400 });
    expect(genai.ctor).not.toHaveBeenCalled();
  });

  it("rejects with 503 when GEMINI_API_KEY is missing", async () => {
    env.keyThrows = true;
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 503 });
    expect(genai.generate).not.toHaveBeenCalled();
  });

  it("maps a model 429 to a 429 AppError", async () => {
    genai.generate.mockRejectedValue({ status: 429 });
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 429 });
  });

  it("maps any other model error to 502", async () => {
    genai.generate.mockRejectedValue(new Error("upstream boom"));
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 502 });
  });

  it("rejects with 502 on empty model text", async () => {
    genai.generate.mockResolvedValue({ text: undefined });
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 502 });
  });

  it("rejects with 502 on unreadable (non-JSON) text", async () => {
    genai.generate.mockResolvedValue({ text: "Sure, here is your plan." });
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 502 });
  });

  it("rejects with 502 on off-schema JSON", async () => {
    genai.generate.mockResolvedValue({ text: JSON.stringify({ title: "x", days: "nope" }) });
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 502 });
  });

  it("rejects with 502 when no day keeps a usable exercise", async () => {
    genai.generate.mockResolvedValue({ text: planText("Unknown Exercise") });
    await expect(generatePlan(context, EX)).rejects.toMatchObject({ status: 502 });
  });

  it("re-throws a non-Zod/non-Syntax error from mapping unchanged", async () => {
    genai.generate.mockResolvedValue({ text: planText("Barbell Bench Press") });
    mapMock.mockImplementationOnce(() => {
      throw new Error("mapping blew up");
    });
    await expect(generatePlan(context, EX)).rejects.toThrow("mapping blew up");
  });
});

describe("generatePlan request shape and success", () => {
  it("sends the JSON mime type, enum-pinned schema and system instruction, and returns the plan", async () => {
    genai.generate.mockResolvedValue({ text: planText("Barbell Bench Press") });
    const plan = await generatePlan(context, EX);

    expect(plan.title).toBe("Strength block");
    expect(plan.days[0].exercises[0].exerciseName).toBe("Barbell Bench Press");

    const config = genai.generate.mock.calls[0][0].config;
    expect(config.responseMimeType).toBe("application/json");
    expect(config.systemInstruction).toBe(SYSTEM_INSTRUCTION);
    expect(config.responseJsonSchema.properties.days.items.properties.exercises.items.properties.exercise_name.enum).toEqual([
      "Barbell Bench Press",
      "Barbell Squat",
    ]);
    expect(genai.generate.mock.calls[0][0].model).toBe("gemini-2.5-flash");
  });

  it("passes GEMINI_BASE_URL as httpOptions.baseUrl only when it is set", async () => {
    genai.generate.mockResolvedValue({ text: planText("Barbell Bench Press") });

    await generatePlan(context, EX);
    expect(genai.ctor).toHaveBeenLastCalledWith({ apiKey: "key-123" });

    env.baseUrl = "https://gateway.example/genai";
    await generatePlan(context, EX);
    expect(genai.ctor).toHaveBeenLastCalledWith({ apiKey: "key-123", httpOptions: { baseUrl: "https://gateway.example/genai" } });
  });
});
