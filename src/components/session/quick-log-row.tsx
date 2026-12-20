"use client";

import { useState } from "react";
import { logSetAction } from "@/actions/sessions";
import { useCelebrate } from "@/components/badge-celebration";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/hooks/use-action";
import { fromKg, toKg } from "@/lib/units";

type Unit = "kg" | "lb";

/** kg <-> lb round-trips through the metric/imperial helpers. */
function kgToUnit(kg: number, unit: Unit): number {
  return fromKg(kg, unit === "lb" ? "imperial" : "metric");
}
function unitToKg(value: number, unit: Unit): number {
  return toKg(value, unit === "lb" ? "imperial" : "metric");
}

/**
 * The log-a-set row for one exercise: weight (with a kg/lb toggle), reps,
 * optional notes, and a big Log button. Prefilled with the last weight so
 * the trainer taps as little as possible between sets.
 */
export function QuickLogRow({
  sessionId,
  exerciseId,
  workoutExerciseId,
  nextSetNumber,
  defaultWeightKg,
  defaultUnit,
  bestWeightKg,
}: {
  sessionId: string;
  exerciseId: string;
  workoutExerciseId?: string;
  nextSetNumber: number;
  defaultWeightKg: number | null;
  defaultUnit: Unit;
  bestWeightKg: number | null;
}) {
  const celebrate = useCelebrate();
  const [unit, setUnit] = useState<Unit>(defaultUnit);
  const [weight, setWeight] = useState(defaultWeightKg === null ? "" : String(kgToUnit(defaultWeightKg, defaultUnit)));
  const [reps, setReps] = useState("");
  const [notes, setNotes] = useState("");
  const log = useAction(logSetAction);

  // Toggle unit and convert the shown value so the real load stays the same.
  function switchUnit(next: Unit) {
    if (next === unit) return;
    const current = Number(weight);
    if (weight.trim() !== "" && !Number.isNaN(current)) {
      setWeight(String(kgToUnit(unitToKg(current, unit), next)));
    }
    setUnit(next);
  }

  const enteredKg = weight.trim() === "" ? null : unitToKg(Number(weight), unit);
  const newBest = enteredKg !== null && bestWeightKg !== null && enteredKg > bestWeightKg;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const result = await log.run({
      sessionId,
      exerciseId,
      workoutExerciseId,
      setNumber: nextSetNumber,
      weight: Number(weight),
      unit,
      reps: Number(reps),
      notes: notes || undefined,
    });
    if (result.ok) {
      celebrate(result.data.newBadges);
      setReps("");
      setNotes("");
    }
  }

  return (
    <form className="space-y-2 rounded-lg bg-muted/40 p-3" onSubmit={submit}>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`weight-${exerciseId}`} className="text-xs">
            Weight
          </Label>
          <div className="flex items-center gap-1">
            <Input
              id={`weight-${exerciseId}`}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="h-11 text-base"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
            />
            <div className="flex shrink-0 overflow-hidden rounded-lg border">
              {(["kg", "lb"] as Unit[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={unit === option}
                  className={
                    unit === option
                      ? "bg-primary px-2.5 py-2 text-sm font-medium text-primary-foreground"
                      : "bg-background px-2.5 py-2 text-sm text-muted-foreground"
                  }
                  onClick={() => switchUnit(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`reps-${exerciseId}`} className="text-xs">
            Reps
          </Label>
          <Input
            id={`reps-${exerciseId}`}
            type="number"
            inputMode="decimal"
            min={0}
            max={500}
            step={1}
            required
            className="h-11 text-base"
            value={reps}
            onChange={(event) => setReps(event.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`setnotes-${exerciseId}`} className="text-xs">
          Notes (optional)
        </Label>
        <Input
          id={`setnotes-${exerciseId}`}
          value={notes}
          maxLength={500}
          placeholder="Felt strong, slow eccentric…"
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>

      {newBest ? <p className="text-xs font-medium text-primary">New best — above the previous top set.</p> : null}

      <Button type="submit" size="lg" className="min-h-11 w-full" disabled={log.pending}>
        {log.pending ? "Logging…" : `Log set ${nextSetNumber}`}
      </Button>
    </form>
  );
}
