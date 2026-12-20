"use client";

import { Dumbbell, Trash2 } from "lucide-react";
import { useState } from "react";
import { addWorkoutExerciseAction, deleteDayAction, updateDayAction, updateWorkoutExerciseAction } from "@/actions/plans";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/empty-state";
import { useAction } from "@/hooks/use-action";
import type { Exercise, WorkoutDayWithExercises, WorkoutExerciseWithExercise } from "@/lib/types";
import { toast } from "sonner";
import { ExercisePickerSheet } from "./exercise-picker";
import { FieldError, WEEKDAYS } from "./shared";
import { WorkoutExerciseRow } from "./workout-exercise-row";

const NO_WEEKDAY = "none";

/** One day of a plan: editable header, its exercises, add/reorder, delete. */
export function DayCard({ day, exercises }: { day: WorkoutDayWithExercises; exercises: Exercise[] }) {
  const [title, setTitle] = useState(day.title);
  const [weekday, setWeekday] = useState<string>(day.weekday === null ? NO_WEEKDAY : String(day.weekday));
  const [focus, setFocus] = useState(day.focus ?? "");
  const [reordering, setReordering] = useState(false);

  const saveDay = useAction(updateDayAction, { success: "Day saved" });
  const removeDay = useAction(deleteDayAction, { success: "Day deleted" });
  const addExercise = useAction(addWorkoutExerciseAction);
  const reorder = useAction(updateWorkoutExerciseAction);

  const dirty =
    title !== day.title ||
    weekday !== (day.weekday === null ? NO_WEEKDAY : String(day.weekday)) ||
    focus !== (day.focus ?? "");

  const addedIds = new Set(day.exercises.map((item) => item.exercise_id));

  // Swap two neighbours by writing their positions. Each call sends the
  // row's own targets so nothing else changes.
  async function swap(a: WorkoutExerciseWithExercise, b: WorkoutExerciseWithExercise) {
    setReordering(true);
    const first = await reorder.run({
      id: a.id,
      targetSets: a.target_sets,
      targetReps: a.target_reps,
      restSeconds: a.rest_seconds,
      notes: a.notes ?? undefined,
      position: b.position,
    });
    if (first.ok) {
      await reorder.run({
        id: b.id,
        targetSets: b.target_sets,
        targetReps: b.target_reps,
        restSeconds: b.rest_seconds,
        notes: b.notes ?? undefined,
        position: a.position,
      });
    }
    setReordering(false);
  }

  return (
    <Card>
      <CardHeader>
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div className="space-y-1">
              <Label htmlFor={`day-title-${day.id}`} className="text-xs">
                Title
              </Label>
              <Input
                id={`day-title-${day.id}`}
                value={title}
                maxLength={80}
                onChange={(event) => setTitle(event.target.value)}
              />
              <FieldError messages={saveDay.fieldErrors.title} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`day-weekday-${day.id}`} className="text-xs">
                Weekday
              </Label>
              <Select value={weekday} onValueChange={setWeekday}>
                <SelectTrigger id={`day-weekday-${day.id}`} className="w-full sm:w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_WEEKDAY}>No weekday</SelectItem>
                  {WEEKDAYS.map((label, index) => (
                    <SelectItem key={label} value={String(index)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor={`day-focus-${day.id}`} className="text-xs">
              Focus
            </Label>
            <Input
              id={`day-focus-${day.id}`}
              value={focus}
              maxLength={120}
              placeholder="Push, legs, conditioning…"
              onChange={(event) => setFocus(event.target.value)}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="text-destructive" disabled={removeDay.pending}>
                  <Trash2 /> Delete day
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {day.title}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    The day and its exercises will be removed from this plan. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => void removeDay.run({ dayId: day.id })}>
                    Delete day
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            {dirty ? (
              <Button
                size="sm"
                disabled={saveDay.pending}
                onClick={() =>
                  void saveDay.run({
                    dayId: day.id,
                    title,
                    weekday: weekday === NO_WEEKDAY ? undefined : Number(weekday),
                    focus: focus || undefined,
                  })
                }
              >
                {saveDay.pending ? "Saving…" : "Save day"}
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-2">
        {day.exercises.length ? (
          day.exercises.map((item, index) => (
            <WorkoutExerciseRow
              key={item.id}
              item={item}
              isFirst={index === 0}
              isLast={index === day.exercises.length - 1}
              reordering={reordering || reorder.pending}
              onMoveUp={() => void swap(item, day.exercises[index - 1])}
              onMoveDown={() => void swap(item, day.exercises[index + 1])}
            />
          ))
        ) : (
          <EmptyState icon={Dumbbell} title="No exercises yet" description="Add the first exercise for this day." />
        )}

        <div className="pt-1">
          <ExercisePickerSheet
            exercises={exercises}
            addedIds={addedIds}
            onPick={async (exercise) => {
              if (addedIds.has(exercise.id)) {
                toast.info(`${exercise.name} is already in this day.`);
                return;
              }
              await addExercise.run({ dayId: day.id, exerciseId: exercise.id });
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
}
