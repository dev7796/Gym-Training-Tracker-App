"use client";

import { ClipboardList, Plus, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { deletePlanAction } from "@/actions/plans";
import { EmptyState } from "@/components/empty-state";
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
import { formatDate } from "@/lib/format";
import type { WorkoutPlanFull } from "@/lib/types";

/** Delete one plan, behind a confirm dialog. */
function DeletePlan({ planId, title }: { planId: string; title: string }) {
  const remove = useAction(deletePlanAction, { success: "Plan deleted" });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${title}`} disabled={remove.pending}>
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            The plan and all of its days and exercises are removed. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void remove.run({ planId })}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Every plan for this trainee, each linking to the builder. */
export function PlansTab({
  traineeId,
  plans,
  onNewPlan,
}: {
  traineeId: string;
  plans: WorkoutPlanFull[];
  onNewPlan: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={onNewPlan}>
          <Plus /> New plan
        </Button>
        <Button size="lg" variant="outline" asChild>
          <Link href={`/trainer/trainees/${traineeId}/plans/ai`}>
            <Sparkles /> Generate AI plan
          </Link>
        </Button>
      </div>

      {plans.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No plans yet"
          description="Build a plan by hand, or generate one with AI and edit it before sharing."
        />
      ) : (
        <ul className="space-y-2">
          {plans.map((plan) => {
            const exerciseCount = plan.days.reduce((sum, day) => sum + day.exercises.length, 0);
            return (
              <li key={plan.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <Link href={`/trainer/trainees/${traineeId}/plans/${plan.id}`} className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{plan.title}</span>
                    <Badge variant={plan.status === "published" ? "default" : "outline"}>
                      {plan.status === "published" ? "Shared" : "Draft"}
                    </Badge>
                    {plan.source === "ai" ? (
                      <Badge variant="secondary">
                        <Sparkles /> AI
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {plan.days.length} {plan.days.length === 1 ? "day" : "days"} · {exerciseCount}{" "}
                    {exerciseCount === 1 ? "exercise" : "exercises"} · updated {formatDate(plan.updated_at)}
                  </p>
                </Link>
                <DeletePlan planId={plan.id} title={plan.title} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
