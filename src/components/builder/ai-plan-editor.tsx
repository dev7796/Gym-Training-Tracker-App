"use client";

import { Trash2 } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExerciseImage } from "@/components/exercise-image";
import type { GeneratedDay, GeneratedExercise, GeneratedPlan } from "@/lib/ai/plan-utils";
import type { Exercise } from "@/lib/types";
import { ExercisePickerSheet } from "./exercise-picker";

/** Edits the AI draft in local state before it is saved. */
export function AiPlanEditor({
  draft,
  exercises,
  onChange,
}: {
  draft: GeneratedPlan;
  exercises: Exercise[];
  onChange: (draft: GeneratedPlan) => void;
}) {
  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises]);

  function updateDay(dayIndex: number, patch: Partial<GeneratedDay>) {
    onChange({ ...draft, days: draft.days.map((day, index) => (index === dayIndex ? { ...day, ...patch } : day)) });
  }

  function updateExercise(dayIndex: number, exIndex: number, patch: Partial<GeneratedExercise>) {
    updateDay(dayIndex, {
      exercises: draft.days[dayIndex].exercises.map((item, index) =>
        index === exIndex ? { ...item, ...patch } : item,
      ),
    });
  }

  function removeExercise(dayIndex: number, exIndex: number) {
    updateDay(dayIndex, { exercises: draft.days[dayIndex].exercises.filter((_, index) => index !== exIndex) });
  }

  function removeDay(dayIndex: number) {
    onChange({ ...draft, days: draft.days.filter((_, index) => index !== dayIndex) });
  }

  function addExercise(dayIndex: number, exercise: Exercise) {
    updateDay(dayIndex, {
      exercises: [
        ...draft.days[dayIndex].exercises,
        {
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          category: exercise.category,
          targetSets: 3,
          targetReps: "10",
          restSeconds: 60,
          notes: "",
        },
      ],
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <Label htmlFor="ai-title">Plan title</Label>
        <Input
          id="ai-title"
          value={draft.title}
          maxLength={120}
          onChange={(event) => onChange({ ...draft, title: event.target.value })}
        />
      </div>

      {draft.summary ? (
        <div className="rounded-lg border bg-muted/40 p-3">
          <p className="text-xs font-medium text-muted-foreground">Summary (saved as plan notes)</p>
          <p className="mt-1 text-sm">{draft.summary}</p>
        </div>
      ) : null}

      {draft.skipped.length ? (
        <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
          Not added (not in your library): {draft.skipped.join(", ")}
        </p>
      ) : null}

      {draft.days.map((day, dayIndex) => {
        const addedIds = new Set(day.exercises.map((item) => item.exerciseId));
        return (
          <Card key={dayIndex}>
            <CardHeader>
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <Label htmlFor={`ai-day-${dayIndex}`} className="text-xs">
                    Day {dayIndex + 1} title
                  </Label>
                  <Input
                    id={`ai-day-${dayIndex}`}
                    value={day.title}
                    maxLength={80}
                    onChange={(event) => updateDay(dayIndex, { title: event.target.value })}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  onClick={() => removeDay(dayIndex)}
                >
                  <Trash2 /> Day
                </Button>
              </div>
              {day.focus ? <p className="text-xs text-muted-foreground">Focus: {day.focus}</p> : null}
            </CardHeader>

            <CardContent className="space-y-2">
              {day.exercises.map((item, exIndex) => {
                const exercise = byId.get(item.exerciseId);
                return (
                  <div key={exIndex} className="rounded-xl border bg-card p-3">
                    <div className="flex items-start gap-3">
                      {exercise ? <ExerciseImage exercise={exercise} className="size-11" /> : null}
                      <p className="min-w-0 flex-1 truncate text-sm font-medium">{item.exerciseName}</p>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${item.exerciseName}`}
                        onClick={() => removeExercise(dayIndex, exIndex)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="space-y-1">
                        <Label className="text-xs">Sets</Label>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={1}
                          max={20}
                          value={String(item.targetSets)}
                          onChange={(event) =>
                            updateExercise(dayIndex, exIndex, { targetSets: Number(event.target.value) || 1 })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Reps</Label>
                        <Input
                          value={item.targetReps}
                          maxLength={20}
                          onChange={(event) => updateExercise(dayIndex, exIndex, { targetReps: event.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Rest (sec)</Label>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={900}
                          value={String(item.restSeconds)}
                          onChange={(event) =>
                            updateExercise(dayIndex, exIndex, { restSeconds: Number(event.target.value) || 0 })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Notes</Label>
                        <Input
                          value={item.notes}
                          maxLength={500}
                          onChange={(event) => updateExercise(dayIndex, exIndex, { notes: event.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              {!day.exercises.length ? (
                <p className="text-sm text-muted-foreground">No exercises in this day.</p>
              ) : null}
              <ExercisePickerSheet
                exercises={exercises}
                addedIds={addedIds}
                onPick={(exercise) => addExercise(dayIndex, exercise)}
              />
            </CardContent>
          </Card>
        );
      })}

      {!draft.days.length ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          Every day was removed. Regenerate or discard to start over.
        </p>
      ) : null}
    </div>
  );
}
