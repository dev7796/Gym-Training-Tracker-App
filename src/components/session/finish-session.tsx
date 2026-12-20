"use client";

import { CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeSessionAction } from "@/actions/sessions";
import { useCelebrate } from "@/components/badge-celebration";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";

/** Session notes and the Finish button that completes the session. */
export function FinishSession({
  sessionId,
  traineeId,
  initialNotes,
}: {
  sessionId: string;
  traineeId: string;
  initialNotes: string | null;
}) {
  const router = useRouter();
  const celebrate = useCelebrate();
  const [notes, setNotes] = useState(initialNotes ?? "");
  const finish = useAction(completeSessionAction);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="session-notes">Session notes</Label>
        <Textarea
          id="session-notes"
          value={notes}
          rows={3}
          maxLength={1000}
          placeholder="How the session went, what to adjust next time."
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button size="lg" className="min-h-12 w-full" disabled={finish.pending}>
            <CheckCircle2 /> {finish.pending ? "Finishing…" : "Finish session"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Finish this session?</AlertDialogTitle>
            <AlertDialogDescription>
              You can still see the logged sets afterwards, but you will not be able to add or remove sets.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep going</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const result = await finish.run({ sessionId, notes: notes || undefined });
                if (result.ok) {
                  celebrate(result.data.newBadges);
                  router.push(`/trainer/trainees/${traineeId}`);
                }
              }}
            >
              Finish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
