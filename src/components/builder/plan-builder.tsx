"use client";

import type { Exercise, WorkoutPlanFull } from "@/lib/types";
import { AddDayDialog } from "./add-day-dialog";
import { DayCard } from "./day-card";
import { PlanDetailsForm } from "./plan-details-form";
import { ShareControls } from "./share-controls";

/** Smallest free day number 1-14, or null when the plan is full. */
function nextFreeDayNumber(used: number[]): number | null {
  const taken = new Set(used);
  for (let n = 1; n <= 14; n += 1) if (!taken.has(n)) return n;
  return null;
}

/** The whole plan builder body (the page renders the header above it). */
export function PlanBuilder({
  plan,
  traineeName,
  exercises,
}: {
  plan: WorkoutPlanFull;
  traineeName: string;
  exercises: Exercise[];
}) {
  const nextDay = nextFreeDayNumber(plan.days.map((day) => day.day_number));

  return (
    <div className="space-y-6">
      <ShareControls plan={plan} traineeName={traineeName} />
      <PlanDetailsForm plan={plan} />

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Days</h2>
          <AddDayDialog planId={plan.id} nextDayNumber={nextDay} />
        </div>

        {plan.days.length ? (
          <div className="space-y-4">
            {plan.days.map((day) => (
              <DayCard key={day.id} day={day} exercises={exercises} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            No days yet. Add the first training day to start building the plan.
          </div>
        )}
      </section>
    </div>
  );
}
