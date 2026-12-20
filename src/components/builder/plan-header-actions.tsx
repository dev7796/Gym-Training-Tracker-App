"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deletePlanAction } from "@/actions/plans";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import type { WorkoutPlan } from "@/lib/types";

/** Status chip and delete action, shown in the page header. */
export function PlanHeaderActions({ plan, traineeId }: { plan: WorkoutPlan; traineeId: string }) {
  const router = useRouter();
  const remove = useAction(deletePlanAction, { success: "Plan deleted" });

  return (
    <>
      <Badge variant={plan.status === "published" ? "default" : "outline"}>
        {plan.status === "published" ? "Shared" : "Draft"}
      </Badge>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Delete plan" className="text-destructive" disabled={remove.pending}>
            <Trash2 />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this plan?</AlertDialogTitle>
            <AlertDialogDescription>
              {plan.title} and all of its days and exercises will be removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                const result = await remove.run({ planId: plan.id });
                if (result.ok) router.push(`/trainer/trainees/${traineeId}`);
              }}
            >
              Delete plan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
