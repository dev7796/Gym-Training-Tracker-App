"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { createExerciseAction, deleteExerciseAction, updateExerciseAction } from "@/actions/exercises";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { CATEGORY_LABELS, type Exercise, type MuscleCategory } from "@/lib/types";
import { FieldError, parseCues, parseMuscles, PICKER_CATEGORIES } from "./shared";

/**
 * Create or edit a trainer's own custom exercise. Shared by the library
 * page and the in-builder "Custom exercise" button. Global exercises are
 * read-only, so this is only ever opened for the trainer's own entries.
 */
export function ExerciseFormDialog({
  mode,
  exercise,
  trigger,
  onSaved,
  allowDelete = false,
}: {
  mode: "create" | "edit";
  exercise?: Exercise;
  trigger: React.ReactNode;
  onSaved?: (exercise: Exercise) => void;
  allowDelete?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(exercise?.name ?? "");
  const [category, setCategory] = useState<MuscleCategory>(exercise?.category ?? "chest");
  const [muscles, setMuscles] = useState((exercise?.target_muscles ?? []).join(", "));
  const [equipment, setEquipment] = useState(exercise?.equipment ?? "");
  const [cues, setCues] = useState((exercise?.form_cues ?? []).join("\n"));
  const [imageUrl, setImageUrl] = useState(exercise?.image_url ?? "");

  const create = useAction(createExerciseAction, { success: "Exercise added" });
  const update = useAction(updateExerciseAction, { success: "Exercise saved" });
  const remove = useAction(deleteExerciseAction, { success: "Exercise deleted" });
  const save = mode === "create" ? create : update;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const payload = {
      name,
      category,
      targetMuscles: parseMuscles(muscles),
      equipment: equipment || undefined,
      formCues: parseCues(cues),
      imageUrl: imageUrl || undefined,
    };
    const result =
      mode === "create" ? await create.run(payload) : await update.run({ id: exercise!.id, ...payload });
    if (result.ok) {
      setOpen(false);
      onSaved?.(result.data);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "New custom exercise" : "Edit exercise"}</DialogTitle>
          <DialogDescription>Only you can see and use your custom exercises.</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={submit}>
          <div className="space-y-1.5">
            <Label htmlFor="exercise-name">Name</Label>
            <Input
              id="exercise-name"
              value={name}
              maxLength={80}
              required
              onChange={(event) => setName(event.target.value)}
            />
            <FieldError messages={save.fieldErrors.name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exercise-category">Category</Label>
            <Select value={category} onValueChange={(value) => setCategory(value as MuscleCategory)}>
              <SelectTrigger id="exercise-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PICKER_CATEGORIES.map((item) => (
                  <SelectItem key={item} value={item}>
                    {CATEGORY_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError messages={save.fieldErrors.category} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exercise-muscles">Target muscles</Label>
            <Input
              id="exercise-muscles"
              value={muscles}
              placeholder="Chest, Triceps, Front delts"
              onChange={(event) => setMuscles(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">Separate with commas. Up to 8.</p>
            <FieldError messages={save.fieldErrors.targetMuscles} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exercise-equipment">Equipment</Label>
            <Input
              id="exercise-equipment"
              value={equipment}
              maxLength={60}
              placeholder="Barbell, bench"
              onChange={(event) => setEquipment(event.target.value)}
            />
            <FieldError messages={save.fieldErrors.equipment} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exercise-cues">Form cues</Label>
            <Textarea
              id="exercise-cues"
              value={cues}
              rows={4}
              placeholder={"One cue per line\nKeep the bar over mid-foot\nBrace before you pull"}
              onChange={(event) => setCues(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">One per line. Up to 6.</p>
            <FieldError messages={save.fieldErrors.formCues} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exercise-image">Picture link</Label>
            <Input
              id="exercise-image"
              type="url"
              value={imageUrl}
              placeholder="https://…"
              onChange={(event) => setImageUrl(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">Optional. Must be an https link.</p>
            <FieldError messages={save.fieldErrors.imageUrl} />
          </div>

          <DialogFooter className="items-center sm:justify-between">
            {allowDelete && mode === "edit" && exercise ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="destructive" size="sm" disabled={remove.pending}>
                    <Trash2 /> Delete
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this exercise?</AlertDialogTitle>
                    <AlertDialogDescription>
                      {exercise.name} will be removed. This cannot be undone. An exercise used in a plan or a logged
                      set cannot be deleted.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={async () => {
                        const result = await remove.run({ id: exercise.id });
                        if (result.ok) setOpen(false);
                      }}
                    >
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={save.pending}>
              {save.pending ? "Saving…" : mode === "create" ? "Add exercise" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
