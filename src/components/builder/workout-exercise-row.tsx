"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { removeWorkoutExerciseAction, updateWorkoutExerciseAction } from "@/actions/plans";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExerciseImage } from "@/components/exercise-image";
import { useAction } from "@/hooks/use-action";
import { CATEGORY_LABELS, type WorkoutExerciseWithExercise } from "@/lib/types";
import { FieldError } from "./shared";

/** One exercise inside a day: editable targets, reorder and remove. */
export function WorkoutExerciseRow({
  item,
  isFirst,
  isLast,
  reordering,
  onMoveUp,
  onMoveDown,
}: {
  item: WorkoutExerciseWithExercise;
  isFirst: boolean;
  isLast: boolean;
  reordering: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const [sets, setSets] = useState(String(item.target_sets));
  const [reps, setReps] = useState(item.target_reps);
  const [rest, setRest] = useState(String(item.rest_seconds));
  const [notes, setNotes] = useState(item.notes ?? "");

  const save = useAction(updateWorkoutExerciseAction, { success: "Exercise updated" });
  const remove = useAction(removeWorkoutExerciseAction);

  const dirty =
    sets !== String(item.target_sets) ||
    reps !== item.target_reps ||
    rest !== String(item.rest_seconds) ||
    notes !== (item.notes ?? "");

  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="flex items-start gap-3">
        <ExerciseImage exercise={item.exercise} className="size-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.exercise.name}</p>
          <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[item.exercise.category]}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move up"
            disabled={isFirst || reordering}
            onClick={onMoveUp}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move down"
            disabled={isLast || reordering}
            onClick={onMoveDown}
          >
            <ArrowDown />
          </Button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor={`sets-${item.id}`} className="text-xs">
            Sets
          </Label>
          <Input
            id={`sets-${item.id}`}
            type="number"
            inputMode="decimal"
            min={1}
            max={20}
            step={1}
            value={sets}
            onChange={(event) => setSets(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`reps-${item.id}`} className="text-xs">
            Reps
          </Label>
          <Input
            id={`reps-${item.id}`}
            value={reps}
            placeholder="8-12"
            maxLength={20}
            onChange={(event) => setReps(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`rest-${item.id}`} className="text-xs">
            Rest (sec)
          </Label>
          <Input
            id={`rest-${item.id}`}
            type="number"
            inputMode="decimal"
            min={0}
            max={900}
            step={5}
            value={rest}
            onChange={(event) => setRest(event.target.value)}
          />
        </div>
        <div className="space-y-1 sm:col-span-1">
          <Label htmlFor={`notes-${item.id}`} className="text-xs">
            Notes
          </Label>
          <Input
            id={`notes-${item.id}`}
            value={notes}
            placeholder="Tempo, cues…"
            maxLength={500}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>

      <FieldError messages={save.fieldErrors.targetReps ?? save.fieldErrors.targetSets ?? save.fieldErrors.restSeconds} />

      <div className="mt-3 flex items-center justify-between gap-2">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="sm" className="text-destructive" disabled={remove.pending}>
              <Trash2 /> Remove
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {item.exercise.name}?</AlertDialogTitle>
              <AlertDialogDescription>It will be taken out of this day.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={() => void remove.run({ id: item.id })}>
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {dirty ? (
          <Button
            size="sm"
            disabled={save.pending}
            onClick={() =>
              void save.run({
                id: item.id,
                targetSets: Number(sets),
                targetReps: reps,
                restSeconds: Number(rest),
                notes: notes || undefined,
              })
            }
          >
            {save.pending ? "Saving…" : "Save"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
