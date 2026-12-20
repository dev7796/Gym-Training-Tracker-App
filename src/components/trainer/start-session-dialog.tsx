"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { startSessionAction } from "@/actions/sessions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import type { WorkoutPlanFull } from "@/lib/types";

const FREE = "free";

/** Start a live session from a planned workout day, or free (no plan). */
export function StartSessionDialog({
  open,
  onOpenChange,
  traineeId,
  plans,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  traineeId: string;
  plans: WorkoutPlanFull[];
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<string>(FREE);
  const start = useAction(startSessionAction);
  const plansWithDays = plans.filter((plan) => plan.days.length > 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        /* v8 ignore else -- controlled dialog with no trigger: Radix only calls onOpenChange(false), so next=true cannot happen */
        if (!next) setChoice(FREE);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start session</DialogTitle>
          <DialogDescription>Pick a workout day to follow, or start a free session.</DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="session-day">Workout</Label>
          <Select value={choice} onValueChange={setChoice}>
            <SelectTrigger id="session-day" className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={FREE}>Free session (no plan)</SelectItem>
              {plansWithDays.map((plan) => (
                <SelectGroup key={plan.id}>
                  <SelectLabel>{plan.title}</SelectLabel>
                  {plan.days.map((day) => (
                    <SelectItem key={day.id} value={day.id}>
                      {day.title} · {day.exercises.length} {day.exercises.length === 1 ? "exercise" : "exercises"}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          {plansWithDays.length === 0 ? (
            <p className="text-xs text-muted-foreground">No plan days yet — a free session logs any exercise.</p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            size="lg"
            disabled={start.pending}
            onClick={async () => {
              const result = await start.run({ traineeId, dayId: choice === FREE ? undefined : choice });
              if (result.ok) {
                onOpenChange(false);
                router.push(`/trainer/sessions/${result.data.id}`);
              }
            }}
          >
            {start.pending ? "Starting..." : "Start session"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
