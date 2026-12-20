/** Unit tests for src/app/api/ai/generate-plan/route.ts. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/captcha", () => ({ verifyCaptcha: vi.fn(async () => {}) }));
vi.mock("@/lib/services/ai-plan", () => ({ generatePlanForTrainee: vi.fn() }));

import { getActorFromRequest } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyCaptcha } from "@/lib/captcha";
import { generatePlanForTrainee } from "@/lib/services/ai-plan";
import { POST } from "@/app/api/ai/generate-plan/route";

const validBody = { traineeId: IDS.trainee, daysPerWeek: 3, captchaToken: "tok" };

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
  vi.mocked(generatePlanForTrainee).mockResolvedValue({ title: "Draft", days: [] } as never);
});

function aiDailyOrder(): number {
  const idx = vi.mocked(enforceRateLimit).mock.calls.findIndex((c) => c[0] === "aiDaily");
  return vi.mocked(enforceRateLimit).mock.invocationCallOrder[idx];
}

describe("POST /api/ai/generate-plan", () => {
  it("verifies the captcha, then the daily quota, then generates — in that order", async () => {
    const response = await call(POST, "/api/ai/generate-plan", { method: "POST", body: validBody });

    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: { title: "Draft", days: [] } });

    expect(verifyCaptcha).toHaveBeenCalledWith("tok", "203.0.113.7");
    expect(enforceRateLimit).toHaveBeenCalledWith("aiDaily", IDS.trainer);
    expect(generatePlanForTrainee).toHaveBeenCalledWith(
      expect.objectContaining({ userId: IDS.trainer }),
      expect.objectContaining({ traineeId: IDS.trainee, daysPerWeek: 3 }),
    );

    const captchaOrder = vi.mocked(verifyCaptcha).mock.invocationCallOrder[0];
    const genOrder = vi.mocked(generatePlanForTrainee).mock.invocationCallOrder[0];
    expect(captchaOrder).toBeLessThan(aiDailyOrder());
    expect(aiDailyOrder()).toBeLessThan(genOrder);
  });

  it("does not touch the daily quota or the generator when the captcha fails", async () => {
    vi.mocked(verifyCaptcha).mockRejectedValue(new AppError(400, "The security check failed. Please try again."));

    const response = await call(POST, "/api/ai/generate-plan", { method: "POST", body: validBody });

    expect(response.status).toBe(400);
    expect((await body(response)).error.message).toBe("The security check failed. Please try again.");
    expect(vi.mocked(enforceRateLimit).mock.calls.some((c) => c[0] === "aiDaily")).toBe(false);
    expect(generatePlanForTrainee).not.toHaveBeenCalled();
  });

  it("returns 403 for a trainee and never verifies the captcha", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));

    const response = await call(POST, "/api/ai/generate-plan", { method: "POST", body: validBody });

    expect(response.status).toBe(403);
    expect(verifyCaptcha).not.toHaveBeenCalled();
    expect(generatePlanForTrainee).not.toHaveBeenCalled();
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    const response = await call(POST, "/api/ai/generate-plan", { method: "POST", body: validBody });
    expect(response.status).toBe(401);
    expect(generatePlanForTrainee).not.toHaveBeenCalled();
  });

  it("returns 400 for a bad body, before the captcha or the generator", async () => {
    const response = await call(POST, "/api/ai/generate-plan", { method: "POST", body: { daysPerWeek: 99 } });

    expect(response.status).toBe(400);
    const payload = await body(response);
    expect(payload.error.fieldErrors).toBeDefined();
    expect(verifyCaptcha).not.toHaveBeenCalled();
    expect(generatePlanForTrainee).not.toHaveBeenCalled();
  });
});
