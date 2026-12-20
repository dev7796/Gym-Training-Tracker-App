"use client";

import { Check, ChevronLeft, Dumbbell, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { CATEGORY_LABELS, type Exercise, type MuscleCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CATEGORY_STYLE, ExerciseImage } from "@/components/exercise-image";
import { ExerciseFormDialog } from "./exercise-form-dialog";
import { PICKER_CATEGORIES } from "./shared";

/**
 * The muscle-category picker. Seven category tiles open a searchable,
 * equipment-filtered list of exercises. `onPick` either adds the exercise
 * to a day (builder) or returns it to local state (AI editor, live session).
 */
function ExercisePicker({
  exercises,
  onPick,
  addedIds,
  pendingId,
}: {
  exercises: Exercise[];
  onPick: (exercise: Exercise) => void;
  /** Exercise ids already in the day/plan, shown as "Added". */
  addedIds?: Set<string>;
  /** Id currently being added (shows a spinner-ish disabled state). */
  pendingId?: string | null;
}) {
  const [category, setCategory] = useState<MuscleCategory | null>(null);
  const [query, setQuery] = useState("");
  const [equipment, setEquipment] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = new Map<MuscleCategory, number>();
    for (const exercise of exercises) map.set(exercise.category, (map.get(exercise.category) ?? 0) + 1);
    return map;
  }, [exercises]);

  const inCategory = useMemo(
    () => (category ? exercises.filter((exercise) => exercise.category === category) : []),
    [exercises, category],
  );

  const equipmentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const exercise of inCategory) if (exercise.equipment) set.add(exercise.equipment);
    return [...set].sort();
  }, [inCategory]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return inCategory.filter(
      (exercise) =>
        (!needle || exercise.name.toLowerCase().includes(needle)) &&
        (!equipment || exercise.equipment === equipment),
    );
  }, [inCategory, query, equipment]);

  // Category grid.
  if (!category) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PICKER_CATEGORIES.map((item) => {
            const style = CATEGORY_STYLE[item];
            const Icon = style.icon;
            return (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setCategory(item);
                  setQuery("");
                  setEquipment(null);
                }}
                className="flex min-h-20 flex-col items-start gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
              >
                <span className={cn("flex size-9 items-center justify-center rounded-lg", style.className)}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-medium leading-tight">{CATEGORY_LABELS[item]}</span>
                <span className="text-xs text-muted-foreground">{counts.get(item) ?? 0} exercises</span>
              </button>
            );
          })}
        </div>
        <ExerciseFormDialog
          mode="create"
          onSaved={onPick}
          trigger={
            <Button variant="outline" className="w-full">
              <Plus /> Custom exercise
            </Button>
          }
        />
      </div>
    );
  }

  // Exercise list inside one category.
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setCategory(null)}>
          <ChevronLeft /> Categories
        </Button>
        <span className="text-sm font-medium">{CATEGORY_LABELS[category]}</span>
      </div>

      <div className="relative">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          placeholder="Search exercises"
          aria-label="Search exercises"
          className="pl-8"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {equipmentOptions.length ? (
        <div className="flex flex-wrap gap-1.5">
          <Button variant={equipment === null ? "default" : "outline"} size="xs" onClick={() => setEquipment(null)}>
            All equipment
          </Button>
          {equipmentOptions.map((item) => (
            <Button
              key={item}
              variant={equipment === item ? "default" : "outline"}
              size="xs"
              onClick={() => setEquipment(item)}
            >
              {item}
            </Button>
          ))}
        </div>
      ) : null}

      {filtered.length ? (
        <ul className="space-y-2">
          {filtered.map((exercise) => {
            const added = addedIds?.has(exercise.id);
            const open = expanded === exercise.id;
            return (
              <li key={exercise.id} className="rounded-xl border bg-card p-3">
                <div className="flex items-start gap-3">
                  <ExerciseImage exercise={exercise} className="size-12" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{exercise.name}</p>
                    {exercise.target_muscles.length ? (
                      <p className="truncate text-xs text-muted-foreground">{exercise.target_muscles.join(", ")}</p>
                    ) : null}
                    {exercise.equipment ? (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Dumbbell className="size-3" aria-hidden /> {exercise.equipment}
                      </p>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    variant={added ? "secondary" : "default"}
                    disabled={added || pendingId === exercise.id}
                    onClick={() => onPick(exercise)}
                  >
                    {added ? (
                      <>
                        <Check /> Added
                      </>
                    ) : (
                      <>
                        <Plus /> Add
                      </>
                    )}
                  </Button>
                </div>
                {exercise.form_cues.length ? (
                  <div className="mt-2">
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      aria-expanded={open}
                      onClick={() => setExpanded(open ? null : exercise.id)}
                    >
                      {open ? "Hide form cues" : "Form cues"}
                    </button>
                    {open ? (
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                        {exercise.form_cues.map((cue, index) => (
                          <li key={index}>{cue}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          No exercises match. Try a different search or add a custom one.
        </p>
      )}

      <ExerciseFormDialog
        mode="create"
        onSaved={onPick}
        trigger={
          <Button variant="outline" className="w-full">
            <Plus /> Custom exercise
          </Button>
        }
      />
    </div>
  );
}

/**
 * The picker wrapped in a bottom sheet (side drawer on md+), with its own
 * trigger button. Used by the builder day cards, the AI editor and the
 * live session screen.
 */
export function ExercisePickerSheet({
  exercises,
  onPick,
  addedIds,
  pendingId,
  triggerLabel = "Add exercises",
  triggerVariant = "outline",
  triggerClassName,
  triggerSize,
}: {
  exercises: Exercise[];
  onPick: (exercise: Exercise) => void;
  addedIds?: Set<string>;
  pendingId?: string | null;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerClassName?: string;
  triggerSize?: "default" | "sm" | "lg";
}) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize} className={triggerClassName}>
          <Plus /> {triggerLabel}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="max-h-[85vh] md:inset-y-0 md:right-0 md:h-full md:max-h-full md:w-full md:max-w-md md:border-l"
      >
        <SheetHeader>
          <SheetTitle>Add exercises</SheetTitle>
          <SheetDescription>Pick a muscle group, then choose exercises.</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto px-4 pb-6">
          <ExercisePicker exercises={exercises} onPick={onPick} addedIds={addedIds} pendingId={pendingId} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
