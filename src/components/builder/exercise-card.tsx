"use client";

import { Dumbbell, Pencil } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ExerciseImage } from "@/components/exercise-image";
import { CATEGORY_LABELS, type Exercise } from "@/lib/types";
import { ExerciseFormDialog } from "./exercise-form-dialog";

/** A library card. Tapping it opens the details; custom ones can be edited. */
export function ExerciseCard({ exercise, isCustom }: { exercise: Exercise; isCustom: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-full items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
      >
        <ExerciseImage exercise={exercise} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium">{exercise.name}</p>
            {isCustom ? (
              <Badge variant="secondary" className="shrink-0">
                Custom
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[exercise.category]}</p>
          {exercise.target_muscles.length ? (
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{exercise.target_muscles.join(", ")}</p>
          ) : null}
          {exercise.equipment ? (
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Dumbbell className="size-3" aria-hidden /> {exercise.equipment}
            </p>
          ) : null}
        </div>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{exercise.name}</DialogTitle>
            <DialogDescription>{CATEGORY_LABELS[exercise.category]}</DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-3">
            <ExerciseImage exercise={exercise} className="size-16" />
            <div className="space-y-1 text-sm">
              {exercise.target_muscles.length ? (
                <p>
                  <span className="text-muted-foreground">Muscles: </span>
                  {exercise.target_muscles.join(", ")}
                </p>
              ) : null}
              <p>
                <span className="text-muted-foreground">Equipment: </span>
                {exercise.equipment ?? "None"}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium">Form cues</p>
            {exercise.form_cues.length ? (
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                {exercise.form_cues.map((cue, index) => (
                  <li key={index}>{cue}</li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No form cues recorded.</p>
            )}
          </div>

          {isCustom ? (
            <ExerciseFormDialog
              mode="edit"
              exercise={exercise}
              allowDelete
              onSaved={() => setOpen(false)}
              trigger={
                <Button variant="outline">
                  <Pencil /> Edit exercise
                </Button>
              }
            />
          ) : (
            <p className="text-xs text-muted-foreground">This is a built-in exercise and cannot be edited.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
