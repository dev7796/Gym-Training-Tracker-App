/**
 * Calls Google Gemini to draft a workout plan.
 * Server only: GEMINI_API_KEY never leaves this file's process.
 *
 * What is sent to Google: height, weight, body fat, goals, injury and
 * equipment notes, and the exercise names. No name, email or user id.
 */
import "server-only";
import { GoogleGenAI } from "@google/genai";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { serverEnv } from "@/lib/env.server";
import type { Exercise } from "@/lib/types";
import {
  buildPrompt,
  mapPlanToLibrary,
  parseAiPlan,
  planJsonSchema,
  SYSTEM_INSTRUCTION,
  type GeneratedPlan,
  type PlanContext,
} from "./plan-utils";

export async function generatePlan(context: PlanContext, exercises: Exercise[]): Promise<GeneratedPlan> {
  if (!exercises.length) throw new AppError(400, "The exercise library is empty. Run supabase/seed.sql first.");

  let apiKey: string;
  try {
    apiKey = serverEnv.geminiApiKey;
  } catch {
    throw new AppError(503, "The AI plan generator is not set up yet. Add GEMINI_API_KEY on the server.");
  }
  const baseUrl = serverEnv.geminiBaseUrl;
  const ai = new GoogleGenAI({ apiKey, ...(baseUrl ? { httpOptions: { baseUrl } } : {}) });

  let text: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model: serverEnv.geminiModel,
      contents: buildPrompt(context, exercises),
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseJsonSchema: planJsonSchema(
          exercises.map((exercise) => exercise.name),
          context.daysPerWeek,
        ),
        temperature: 0.6,
        maxOutputTokens: 8192,
        abortSignal: AbortSignal.timeout(45_000),
      },
    });
    text = response.text;
  } catch (error) {
    const status = (error as { status?: number } | null)?.status;
    console.error("[ai] Gemini request failed", status, (error as Error | null)?.message);
    if (status === 429) {
      throw new AppError(429, "The AI quota is used up for now. Try again in a minute.");
    }
    throw new AppError(502, "The AI service did not answer. Please try again.");
  }

  if (!text) throw new AppError(502, "The AI returned an empty plan. Please try again.");

  let plan: GeneratedPlan;
  try {
    plan = mapPlanToLibrary(parseAiPlan(text), exercises);
  } catch (error) {
    if (error instanceof ZodError || error instanceof SyntaxError) {
      console.error("[ai] plan failed validation", error.message);
      throw new AppError(502, "The AI returned a plan we could not read. Please try again.");
    }
    throw error;
  }

  if (!plan.days.length) throw new AppError(502, "The AI plan had no usable exercises. Please try again.");
  return plan;
}
