"use client";

import { Send } from "lucide-react";
import { useState } from "react";
import { requestTrainerAction } from "@/actions/roster";
import { TrainerPicker, type PickedTrainer } from "@/components/trainer-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";

/**
 * Lets a trainee pick a trainer and send a request. Reused for the
 * "no trainer yet" and "request declined" states; sending again replaces
 * any earlier request.
 */
export function TrainerRequestCard({ title, description }: { title: string; description: string }) {
  const [picked, setPicked] = useState<PickedTrainer | null>(null);
  const request = useAction(requestTrainerAction, { success: "Request sent to your trainer" });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <TrainerPicker value={picked} onChange={setPicked} />
        <Button
          size="lg"
          className="w-full"
          disabled={!picked || request.pending}
          onClick={() => picked && void request.run({ trainerId: picked.id })}
        >
          <Send /> {request.pending ? "Sending..." : "Send request"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Your trainer approves the request before coaching begins.
        </p>
      </CardContent>
    </Card>
  );
}
