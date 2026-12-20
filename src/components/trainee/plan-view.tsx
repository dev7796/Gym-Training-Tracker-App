"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { ExerciseImage } from "@/components/exercise-image";
import { Button } from "@/components/ui/button";
import { formatRest } from "@/lib/format";
import type { ExerciseHistory, UnitSystem, WorkoutExerciseWithExercise, WorkoutPlanFull } from "@/lib/types";
import { formatWeight } from "@/lib/units";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** One exercise within a day: target, rest, the trainer's note, form cues and past lift. */
function ExerciseRow({
  item,
  unitSystem,
  past,
}: {
  item: WorkoutExerciseWithExercise;
  unitSystem: UnitSystem;
  past: ExerciseHistory | undefined;
}) {
  const [showCues, setShowCues] = useState(false);
  const cues = item.exercise.form_cues ?? [];

  return (
    <li className="rounded-xl border bg-card p-3">
      <div className="flex gap-3">
        <ExerciseImage exercise={item.exercise} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{item.exercise.name}</p>
          <p className="text-sm text-muted-foreground">
            {item.target_sets} sets × {item.target_reps} · Rest {formatRest(item.rest_seconds)}
          </p>
          {item.notes ? <p className="mt-1 text-sm">{item.notes}</p> : null}
          {past ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Last: {formatWeight(past.last_weight_kg, unitSystem)} × {past.last_reps} | Best:{" "}
              {formatWeight(past.best_weight_kg, unitSystem)}
            </p>
          ) : null}
        </div>
      </div>
      {cues.length ? (
        <div className="mt-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            aria-expanded={showCues}
            onClick={() => setShowCues((open) => !open)}
          >
            <ChevronDown className={cn("transition-transform", showCues && "rotate-180")} /> Form cues
          </Button>
          {showCues ? (
            <ul className="mt-1 list-disc space-y-1 pl-9 text-sm text-muted-foreground">
              {cues.map((cue, index) => (
                <li key={index}>{cue}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Read-only day-wise view of a published plan: a horizontally scrollable day
 * selector plus the chosen day's exercises. The selection is local view state
 * only; a trainee cannot change the plan.
 */
export function PlanView({
  plan,
  history,
  unitSystem,
}: {
  plan: WorkoutPlanFull;
  history: Record<string, ExerciseHistory>;
  unitSystem: UnitSystem;
}) {
  const days = plan.days;
  const [activeId, setActiveId] = useState(days[0]?.id ?? "");
  const active = days.find((day) => day.id === activeId) ?? days[0];

  if (!active) {
    return <p className="text-sm text-muted-foreground">This plan has no days yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((day) => {
          const selected = day.id === active.id;
          return (
            <button
              key={day.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setActiveId(day.id)}
              className={cn(
                "flex min-h-11 shrink-0 flex-col items-start rounded-lg border px-3 py-1.5 text-left transition-colors",
                selected ? "border-primary bg-primary/10" : "hover:bg-muted",
              )}
            >
              <span className="text-sm font-medium">Day {day.day_number}</span>
              <span className="text-xs text-muted-foreground">
                {day.weekday !== null ? WEEKDAYS[day.weekday] : day.title}
              </span>
            </button>
          );
        })}
      </div>

      {active.focus ? <p className="text-sm text-muted-foreground">{active.focus}</p> : null}

      {active.exercises.length ? (
        <ul className="space-y-2">
          {active.exercises.map((item) => (
            <ExerciseRow key={item.id} item={item} unitSystem={unitSystem} past={history[item.exercise_id]} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No exercises on this day.</p>
      )}
    </div>
  );
}
