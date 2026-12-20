"use client";

import type { MuscleCategory } from "@/lib/types";

/** Weekday labels. The database stores 0 = Sunday ... 6 = Saturday. */
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** "Day 3" or, when a weekday is set, "Day 3 / Monday". */
export function defaultDayTitle(dayNumber: number, weekday?: number | null): string {
  return weekday === undefined || weekday === null ? `Day ${dayNumber}` : `Day ${dayNumber} / ${WEEKDAYS[weekday]}`;
}

/** One-line field error under an input. */
export function FieldError({ messages }: { messages?: string[] }) {
  return messages?.length ? <p className="text-xs text-destructive">{messages[0]}</p> : null;
}

/** Target muscles come in as a comma list; form cues as one per line. */
export function parseMuscles(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
}

export function parseCues(text: string): string[] {
  return text
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);
}

/** Categories shown in the picker, in a stable order. */
export const PICKER_CATEGORIES: MuscleCategory[] = ["chest", "arms", "legs", "back", "shoulders", "core", "cardio"];
