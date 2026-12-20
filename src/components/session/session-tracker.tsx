"use client";

import { Dumbbell } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { ExercisePickerSheet } from "@/components/builder/exercise-picker";
import type {
  Exercise,
  ExerciseHistory,
  SessionLog,
  UnitSystem,
  WorkoutDayWithExercises,
} from "@/lib/types";
import { ExerciseLogCard, type SessionEntry } from "./exercise-log-card";
import { FinishSession } from "./finish-session";

/**
 * The live session screen body. Planned exercises come first (in plan
 * order), then any extra exercise that already has logs or is added here.
 * Phone-first: one column, big touch targets.
 */
export function SessionTracker({
  sessionId,
  traineeId,
  completed,
  day,
  logs,
  exercises,
  history,
  allExercises,
  unitSystem,
  initialNotes,
}: {
  sessionId: string;
  traineeId: string;
  completed: boolean;
  day: WorkoutDayWithExercises | null;
  logs: SessionLog[];
  exercises: Record<string, Exercise>;
  history: Record<string, ExerciseHistory>;
  allExercises: Exercise[];
  unitSystem: UnitSystem;
  initialNotes: string | null;
}) {
  const [added, setAdded] = useState<Exercise[]>([]);

  const planned = day?.exercises ?? [];
  const plannedIds = new Set(planned.map((item) => item.exercise_id));

  const logsByExercise: Record<string, SessionLog[]> = {};
  for (const log of logs) (logsByExercise[log.exercise_id] ??= []).push(log);
  for (const key of Object.keys(logsByExercise)) {
    logsByExercise[key].sort((a, b) => a.set_number - b.set_number);
  }

  const extraIds = [...new Set(logs.map((log) => log.exercise_id))].filter((id) => !plannedIds.has(id));

  const entries: SessionEntry[] = [
    ...planned.map((item) => ({
      exercise: item.exercise,
      workoutExerciseId: item.id,
      target: { sets: item.target_sets, reps: item.target_reps, rest: item.rest_seconds },
    })),
    ...extraIds.flatMap((id) => (exercises[id] ? [{ exercise: exercises[id] }] : [])),
    ...added
      .filter((exercise) => !plannedIds.has(exercise.id) && !extraIds.includes(exercise.id))
      .map((exercise) => ({ exercise })),
  ];

  const presentIds = new Set(entries.map((entry) => entry.exercise.id));

  return (
    <div className="space-y-4">
      {entries.length ? (
        entries.map((entry) => (
          <ExerciseLogCard
            key={entry.exercise.id}
            entry={entry}
            sessionId={sessionId}
            logs={logsByExercise[entry.exercise.id] ?? []}
            history={history[entry.exercise.id]}
            unitSystem={unitSystem}
            completed={completed}
          />
        ))
      ) : (
        <EmptyState
          icon={Dumbbell}
          title={completed ? "No sets were logged" : "Nothing logged yet"}
          description={completed ? undefined : "Add an exercise below, or start logging a planned one."}
        />
      )}

      {!completed ? (
        <>
          <ExercisePickerSheet
            exercises={allExercises}
            addedIds={presentIds}
            triggerLabel="Add exercise"
            triggerClassName="w-full"
            triggerSize="lg"
            onPick={(exercise) => {
              if (presentIds.has(exercise.id)) {
                toast.info(`${exercise.name} is already in this session.`);
                return;
              }
              setAdded((prev) => [...prev, exercise]);
            }}
          />
          <FinishSession sessionId={sessionId} traineeId={traineeId} initialNotes={initialNotes} />
        </>
      ) : null}
    </div>
  );
}
