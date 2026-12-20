"use client";

import { useState } from "react";
import { updatePlanAction } from "@/actions/plans";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import type { WorkoutPlan } from "@/lib/types";
import { FieldError } from "./shared";

/** Editable plan title and notes. */
export function PlanDetailsForm({ plan }: { plan: WorkoutPlan }) {
  const [title, setTitle] = useState(plan.title);
  const [notes, setNotes] = useState(plan.notes ?? "");
  const save = useAction(updatePlanAction, { success: "Plan saved" });
  const dirty = title !== plan.title || notes !== (plan.notes ?? "");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan details</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save.run({ planId: plan.id, title, notes: notes || undefined });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="plan-title">Title</Label>
            <Input
              id="plan-title"
              value={title}
              maxLength={120}
              required
              onChange={(event) => setTitle(event.target.value)}
            />
            <FieldError messages={save.fieldErrors.title} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="plan-notes">Notes</Label>
            <Textarea
              id="plan-notes"
              value={notes}
              rows={3}
              maxLength={2000}
              placeholder="How to run this plan, progression rules, anything the trainee should know."
              onChange={(event) => setNotes(event.target.value)}
            />
            <FieldError messages={save.fieldErrors.notes} />
          </div>
          <Button type="submit" disabled={save.pending || !dirty}>
            {save.pending ? "Saving…" : "Save details"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
