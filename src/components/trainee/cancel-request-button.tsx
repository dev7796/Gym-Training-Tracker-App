"use client";

import { X } from "lucide-react";
import { cancelTrainerRequestAction } from "@/actions/roster";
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
import { useAction } from "@/hooks/use-action";

/** Withdraws a pending or declined trainer request, after an AlertDialog confirm. */
export function CancelRequestButton() {
  const cancel = useAction(cancelTrainerRequestAction, { success: "Request cancelled" });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="outline" size="lg" disabled={cancel.pending}>
          <X /> {cancel.pending ? "Cancelling..." : "Cancel request"}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this request?</AlertDialogTitle>
          <AlertDialogDescription>
            Your trainer will no longer see it. You can send a new request to any trainer afterwards.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep waiting</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void cancel.run(undefined)}>
            Cancel request
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
