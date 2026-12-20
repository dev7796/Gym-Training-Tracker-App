"use client";

import { Trash2 } from "lucide-react";
import { deleteLogAction } from "@/actions/sessions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ExerciseImage } from "@/components/exercise-image";
import { useAction } from "@/hooks/use-action";
import type { Exercise, ExerciseHistory, SessionLog, UnitSystem } from "@/lib/types";
import { formatRest } from "@/lib/format";
import { formatWeight } from "@/lib/units";
import { QuickLogRow } from "./quick-log-row";

export interface SessionEntry {
  exercise: Exercise;
  workoutExerciseId?: string;
  target?: { sets: number; reps: string; rest: number };
}

/** One exercise in the live tracker: target, history, logged sets, log row. */
export function ExerciseLogCard({
  entry,
  sessionId,
  logs,
  history,
  unitSystem,
  completed,
}: {
  entry: SessionEntry;
  sessionId: string;
  logs: SessionLog[];
  history: ExerciseHistory | undefined;
  unitSystem: UnitSystem;
  completed: boolean;
}) {
  const remove = useAction(deleteLogAction);
  const { exercise, target, workoutExerciseId } = entry;

  const lastInSession = logs.length ? logs[logs.length - 1].weight_kg : null;
  const defaultWeightKg = lastInSession ?? history?.last_weight_kg ?? null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <ExerciseImage exercise={exercise} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{exercise.name}</p>
            {target ? (
              <p className="text-sm text-muted-foreground">
                {target.sets} sets × {target.reps}, rest {formatRest(target.rest)}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Added this session</p>
            )}
            <p className="mt-1 text-sm font-medium">
              {history ? (
                <>
                  Last: {formatWeight(history.last_weight_kg, unitSystem)} × {history.last_reps}
                  <span className="text-muted-foreground"> | </span>
                  Best: {formatWeight(history.best_weight_kg, unitSystem)}
                </>
              ) : (
                <span className="text-muted-foreground">First time: no history yet</span>
              )}
            </p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {logs.length ? (
          <ul className="space-y-1.5">
            {logs.map((log) => (
              <li key={log.id} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
                  {log.set_number}
                </span>
                <span className="font-medium">{formatWeight(log.weight_kg, unitSystem)}</span>
                <span className="text-muted-foreground">× {log.reps}</span>
                {log.notes ? <span className="min-w-0 flex-1 truncate text-muted-foreground">{log.notes}</span> : <span className="flex-1" />}
                {!completed ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete set ${log.set_number}`}
                    disabled={remove.pending}
                    onClick={() => void remove.run({ logId: log.id })}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No sets logged yet.</p>
        )}

        {!completed ? (
          <QuickLogRow
            sessionId={sessionId}
            exerciseId={exercise.id}
            workoutExerciseId={workoutExerciseId}
            nextSetNumber={logs.length + 1}
            defaultWeightKg={defaultWeightKg}
            defaultUnit={unitSystem === "imperial" ? "lb" : "kg"}
            bestWeightKg={history?.best_weight_kg ?? null}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
