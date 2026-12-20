"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createPlanAction } from "@/actions/plans";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";

/** Create a blank draft plan, then jump to the builder page for it. */
export function NewPlanDialog({
  open,
  onOpenChange,
  traineeId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  traineeId: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const create = useAction(createPlanAction);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        /* v8 ignore else -- controlled dialog with no trigger: Radix only calls onOpenChange(false), so next=true cannot happen */
        if (!next) {
          setTitle("");
          setNotes("");
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New plan</DialogTitle>
          <DialogDescription>Start a draft. You add days and exercises on the next screen.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await create.run({ traineeId, title, notes });
            if (result.ok) {
              onOpenChange(false);
              router.push(`/trainer/trainees/${traineeId}/plans/${result.data.id}`);
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="plan-title">Plan name</Label>
            <Input
              id="plan-title"
              value={title}
              maxLength={120}
              required
              autoFocus
              placeholder="e.g. Push / Pull / Legs"
              onChange={(event) => setTitle(event.target.value)}
            />
            {create.fieldErrors.title?.[0] ? <p className="text-xs text-destructive">{create.fieldErrors.title[0]}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-notes">Notes (optional)</Label>
            <Textarea
              id="plan-notes"
              value={notes}
              maxLength={2000}
              rows={3}
              placeholder="Anything to remember about this plan."
              onChange={(event) => setNotes(event.target.value)}
            />
            {create.fieldErrors.notes?.[0] ? <p className="text-xs text-destructive">{create.fieldErrors.notes[0]}</p> : null}
          </div>
          <DialogFooter>
            <Button type="submit" size="lg" disabled={create.pending}>
              {create.pending ? "Creating..." : "Create & open"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
