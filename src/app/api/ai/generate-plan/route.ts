/**
 * POST /api/ai/generate-plan
 * Body: { traineeId, daysPerWeek, sessionMinutes?, experience?, focus?, captchaToken }
 *
 * Returns a DRAFT plan for the trainer to review. Nothing is saved here.
 * Guards, in order: origin check, trainer session, burst rate limit, CAPTCHA,
 * daily limit, roster check, then the Gemini call.
 */
import { verifyCaptcha } from "@/lib/captcha";
import { apiRoute, preflight, readJson } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { generatePlanForTrainee } from "@/lib/services/ai-plan";
import { aiGenerateSchema } from "@/lib/validation";

export const maxDuration = 60; // seconds; the model can take a while

export const OPTIONS = preflight;

export const POST = apiRoute(
  async ({ actor, request, ip }) => {
    const input = aiGenerateSchema.parse(await readJson(request));
    // CAPTCHA first: a failed check must not use up one of the trainer's daily generations.
    await verifyCaptcha(input.captchaToken, ip);
    await enforceRateLimit("aiDaily", actor.userId);
    return generatePlanForTrainee(actor, input);
  },
  { auth: "trainer", limit: "ai" },
);
