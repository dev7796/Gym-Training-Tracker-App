"use client";

import { Dumbbell, Play } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SessionSummary } from "@/components/trainer/types";
import { formatDateTime } from "@/lib/format";
import type { UnitSystem } from "@/lib/types";
import { formatWeight } from "@/lib/units";

/** The heaviest set logged for each exercise in a session. */
function topSets(session: SessionSummary) {
  const best = new Map<string, { name: string; weightKg: number; reps: number }>();
  for (const log of session.logs) {
    const name = log.exercise?.name ?? "Exercise";
    const key = log.exercise?.id ?? log.exercise_id;
    const current = best.get(key);
    if (!current || log.weight_kg > current.weightKg) {
      best.set(key, { name, weightKg: log.weight_kg, reps: log.reps });
    }
  }
  return [...best.values()];
}

/** Start a new session, and list past ones with their top sets. */
export function SessionsTab({
  sessions,
  unitSystem,
  onStartSession,
}: {
  sessions: SessionSummary[];
  unitSystem: UnitSystem;
  onStartSession: () => void;
}) {
  return (
    <div className="space-y-4">
      <Button size="lg" onClick={onStartSession}>
        <Play /> Start session
      </Button>

      {sessions.length === 0 ? (
        <EmptyState
          icon={Dumbbell}
          title="No sessions yet"
          description="Start a session to log sets live. Completed sessions show up here."
        />
      ) : (
        <ul className="space-y-2">
          {sessions.map((session) => {
            const completed = Boolean(session.completed_at);
            const sets = topSets(session);
            return (
              <li key={session.id} className="rounded-xl border bg-card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{formatDateTime(session.started_at)}</span>
                  <Badge variant={completed ? "secondary" : "default"}>{completed ? "Completed" : "In progress"}</Badge>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {session.logs.length} {session.logs.length === 1 ? "set" : "sets"}
                  </span>
                  {!completed ? (
                    <Button variant="outline" size="sm" className="ml-auto" asChild>
                      <Link href={`/trainer/sessions/${session.id}`}>Resume</Link>
                    </Button>
                  ) : null}
                </div>
                {sets.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    {sets.map((set) => (
                      <li key={set.name}>
                        <span className="text-foreground">{set.name}</span> {formatWeight(set.weightKg, unitSystem)} × {set.reps}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">No sets logged.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
