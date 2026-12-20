/**
 * Unit helpers. The database stores kg and cm. The UI may show lb and in.
 * Convert at the edge: on the way in from a form, on the way out to the screen.
 */
import type { UnitSystem } from "./types";

const LB_PER_KG = 2.2046226218;
const CM_PER_IN = 2.54;

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function kgToLb(kg: number): number {
  return round(kg * LB_PER_KG, 1);
}

export function lbToKg(lb: number): number {
  return round(lb / LB_PER_KG, 2);
}

export function cmToIn(cm: number): number {
  return round(cm / CM_PER_IN, 1);
}

export function inToCm(inches: number): number {
  return round(inches * CM_PER_IN, 1);
}

/** Form value (in the user's unit) -> kg for the database. */
export function toKg(value: number, system: UnitSystem): number {
  return system === "imperial" ? lbToKg(value) : round(value, 2);
}

/** Form value (in the user's unit) -> cm for the database. */
export function toCm(value: number, system: UnitSystem): number {
  return system === "imperial" ? inToCm(value) : round(value, 1);
}

/** kg from the database -> number to show in the user's unit. */
export function fromKg(kg: number, system: UnitSystem): number {
  return system === "imperial" ? kgToLb(kg) : round(kg, 1);
}

/** cm from the database -> number to show in the user's unit. */
export function fromCm(cm: number, system: UnitSystem): number {
  return system === "imperial" ? cmToIn(cm) : round(cm, 1);
}

export function weightUnit(system: UnitSystem): "kg" | "lb" {
  return system === "imperial" ? "lb" : "kg";
}

export function lengthUnit(system: UnitSystem): "cm" | "in" {
  return system === "imperial" ? "in" : "cm";
}

/** "82.5 kg" / "181.9 lb". Returns a dash when there is no value. */
export function formatWeight(kg: number | null | undefined, system: UnitSystem): string {
  if (kg === null || kg === undefined) return "–";
  return `${fromKg(Number(kg), system)} ${weightUnit(system)}`;
}

/** "92 cm" / "36.2 in". Returns a dash when there is no value. */
export function formatLength(cm: number | null | undefined, system: UnitSystem): string {
  if (cm === null || cm === undefined) return "–";
  return `${fromCm(Number(cm), system)} ${lengthUnit(system)}`;
}

/** Whole days between a past date and now (never negative). */
export function daysSince(iso: string | Date, now: Date = new Date()): number {
  const then = typeof iso === "string" ? new Date(iso) : iso;
  return Math.max(0, Math.floor((now.getTime() - then.getTime()) / 86_400_000));
}
