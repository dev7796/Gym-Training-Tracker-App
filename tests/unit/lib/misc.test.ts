// Fills the remaining branches alongside lib.test.ts: errors.fromDbError cases, the
// format/units helpers and branches not hit there, request-url's no-header fallback,
// plan-utils buildPrompt with missing facts + a trainer focus, badge-meta, and cn.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError, actionError, fromDbError, toAppError } from "@/lib/errors";
import { formatDate, formatDateTime, formatShortDate, timeAgo } from "@/lib/format";
import { daysSince } from "@/lib/units";
import { sameHostUrl } from "@/lib/request-url";
import { badgeMeta, BADGE_META } from "@/lib/badge-meta";
import { cn } from "@/lib/utils";
import { buildPrompt, type PlanContext } from "@/lib/ai/plan-utils";
import {
  cmToIn,
  fromCm,
  fromKg,
  inToCm,
  lbToKg,
  lengthUnit,
  toCm,
  toKg,
  weightUnit,
  formatLength,
  formatWeight,
} from "@/lib/units";
import { makeExercise } from "../../helpers/fixtures";

describe("fromDbError remaining cases", () => {
  it("maps each Postgres code to the right status", () => {
    expect(fromDbError({ code: "23503" }).status).toBe(409);
    expect(fromDbError({ code: "23514" }).status).toBe(400);
    expect(fromDbError({ code: "22P02" }).status).toBe(400);
    expect(fromDbError({ code: "22003" }).status).toBe(400);
    expect(fromDbError({ code: "PGRST116" }).status).toBe(404);
  });
});

describe("errors: form-level Zod issue and Next.js control flow", () => {
  it("files an object-level refine failure under _form", () => {
    const result = z.object({ a: z.string() }).safeParse({ a: "x" });
    // Force a root-level (empty path) issue via a refine.
    const rooted = z
      .object({ a: z.string() })
      .refine(() => false, "Something about the whole form.")
      .safeParse({ a: "x" });
    expect(result.success).toBe(true);
    const appError = toAppError(rooted.error);
    expect(appError.fieldErrors).toEqual({ _form: ["Something about the whole form."] });
  });

  it("re-throws a Next.js HTTP control-flow error from actionError", () => {
    const httpError = Object.assign(new Error("not found"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(() => actionError(httpError)).toThrow();
    // A plain AppError is still returned, not thrown.
    expect(actionError(new AppError(400, "bad")).ok).toBe(false);
  });
});

describe("format helpers not covered elsewhere", () => {
  it("formats a short date and a date-time from both a string and a Date", () => {
    expect(formatShortDate("2026-12-20T12:00:00Z")).toBe("Dec 20");
    expect(formatShortDate(new Date("2026-12-20T12:00:00Z"))).toBe("Dec 20");
    expect(formatDateTime(new Date("2026-12-20T15:15:00Z"))).toContain("Dec 20");
    expect(formatDateTime("2026-12-20T15:15:00Z")).toContain("Dec 20");
    expect(formatDate(new Date("2026-12-20T12:00:00Z"))).toBe("Dec 20, 2026");
  });

  it("falls back to a full date once more than a week has passed", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(timeAgo("2026-12-01T12:00:00Z", now)).toBe("Dec 1, 2026");
  });
});

describe("unit conversions and labels", () => {
  it("converts both directions and formats in both systems", () => {
    expect(cmToIn(2.54)).toBe(1);
    expect(inToCm(1)).toBe(2.5);
    expect(lbToKg(2.2046226218)).toBe(1);
    expect(toKg(10, "metric")).toBe(10);
    expect(toCm(10, "metric")).toBe(10);
    expect(fromKg(10, "metric")).toBe(10);
    expect(fromCm(2.54, "imperial")).toBe(1);
    expect(fromCm(10, "metric")).toBe(10);
    expect(weightUnit("metric")).toBe("kg");
    expect(weightUnit("imperial")).toBe("lb");
    expect(lengthUnit("metric")).toBe("cm");
    expect(lengthUnit("imperial")).toBe("in");
    expect(formatWeight(80, "metric")).toBe("80 kg");
    expect(formatWeight(undefined, "metric")).toBe("–");
    expect(formatLength(null, "metric")).toBe("–");
    expect(formatLength(90, "metric")).toBe("90 cm");
  });

  it("counts days since a Date value as well as an ISO string", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(daysSince(new Date("2026-12-13T12:00:00Z"), now)).toBe(7);
  });
});

describe("sameHostUrl without headers", () => {
  it("falls back to the request's own host and protocol", () => {
    const url = sameHostUrl(new Request("http://localhost:3000/x"), "/trainer");
    expect(url.href).toBe("http://localhost:3000/trainer");
  });
});

describe("buildPrompt with missing facts and a focus", () => {
  const context: PlanContext = {
    heightCm: null, weightKg: null, bodyFatPct: null, targetWeightKg: null,
    goals: null, injuries: "<>", equipment: null, daysPerWeek: 3, sessionMinutes: 45,
    experience: "beginner", focus: "Upper body <hypertrophy>",
  };

  it("prints 'not provided' for empty facts/notes and includes the cleaned focus", () => {
    const prompt = buildPrompt(context, [makeExercise({ name: "Pull-Up", category: "back" })]);
    expect(prompt).toContain("Height: not provided");
    expect(prompt).toContain("Goals: not provided");
    expect(prompt).toContain("Injuries or limitations: not provided"); // "<>" cleans to empty
    expect(prompt).toContain("Trainer's focus for this plan: Upper body hypertrophy");
    expect(prompt).not.toContain("<hypertrophy>");
  });
});

describe("badge-meta and cn", () => {
  it("returns the matching meta for every badge type and falls back for an unknown one", () => {
    expect(badgeMeta("weight_loss")).toBe(BADGE_META.weight_loss);
    expect(badgeMeta("body_fat")).toBe(BADGE_META.body_fat);
    expect(badgeMeta("streak")).toBe(BADGE_META.streak);
    expect(badgeMeta("personal_record")).toBe(BADGE_META.personal_record);
    expect(badgeMeta("not-a-type")).toBe(BADGE_META.personal_record);
  });

  it("merges class names", () => {
    expect(typeof cn("a", "b")).toBe("string");
    expect(cn("p-2", "p-4")).toContain("p-4");
  });
});
