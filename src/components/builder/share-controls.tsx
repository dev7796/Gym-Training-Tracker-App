"use client";

import { Check, Share2 } from "lucide-react";
import { publishPlanAction, unpublishPlanAction } from "@/actions/plans";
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
import { Card, CardContent } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";
import type { WorkoutPlan } from "@/lib/types";

/**
 * Share a draft with the trainee (publish) or pull it back (unpublish).
 * The server refuses to share an empty plan; its message is toasted.
 */
export function ShareControls({ plan, traineeName }: { plan: WorkoutPlan; traineeName: string }) {
  const publish = useAction(publishPlanAction, { success: `Shared with ${traineeName}` });
  const unpublish = useAction(unpublishPlanAction, { success: "Moved back to draft" });
  const published = plan.status === "published";

  return (
    <Card className={published ? "ring-primary/30" : undefined}>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        {published ? (
          <>
            <div className="flex items-center gap-2 text-sm">
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Check className="size-4" aria-hidden />
              </span>
              <div>
                <p className="font-medium">Shared with {traineeName}</p>
                <p className="text-xs text-muted-foreground">They can see this plan and were notified.</p>
              </div>
            </div>
            <Button variant="outline" disabled={unpublish.pending} onClick={() => void unpublish.run({ planId: plan.id })}>
              {unpublish.pending ? "Working…" : "Unshare"}
            </Button>
          </>
        ) : (
          <>
            <div className="text-sm">
              <p className="font-medium">Not shared yet</p>
              <p className="text-xs text-muted-foreground">{traineeName} cannot see this plan while it is a draft.</p>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button disabled={publish.pending}>
                  <Share2 /> Share to Trainee
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Share this plan?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {traineeName} will see this plan and get a notification.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void publish.run({ planId: plan.id })}>
                    Share
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </CardContent>
    </Card>
  );
}
