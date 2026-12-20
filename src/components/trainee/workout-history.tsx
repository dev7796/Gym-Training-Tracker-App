import { Dumbbell } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { SessionSummary } from "@/lib/services/sessions";
import type { UnitSystem } from "@/lib/types";
import { formatWeight } from "@/lib/units";

/** Groups a session's logged sets by exercise, each set as "60 kg × 8". */
function groupByExercise(logs: SessionSummary["logs"], unitSystem: UnitSystem) {
  const groups = new Map<string, { name: string; sets: string[] }>();
  for (const log of logs) {
    const existing = groups.get(log.exercise_id) ?? { name: log.exercise?.name ?? "Exercise", sets: [] };
    existing.sets.push(`${formatWeight(log.weight_kg, unitSystem)} × ${log.reps}`);
    groups.set(log.exercise_id, existing);
  }
  return [...groups.values()];
}

/** Read-only list of past training sessions and the sets lifted in each. */
export function WorkoutHistory({
  sessions,
  unitSystem,
}: {
  sessions: SessionSummary[];
  unitSystem: UnitSystem;
}) {
  if (!sessions.length) {
    return (
      <EmptyState
        icon={Dumbbell}
        title="No workouts logged yet"
        description="Sessions your trainer runs with you will appear here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {sessions.map((session) => {
        const groups = groupByExercise(session.logs, unitSystem);
        return (
          <div key={session.id} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium">{formatDate(session.started_at)}</p>
              <Badge variant={session.completed_at ? "default" : "secondary"}>
                {session.completed_at ? "Completed" : "In progress"}
              </Badge>
            </div>
            {groups.length ? (
              <ul className="mt-3 space-y-2">
                {groups.map((group, index) => (
                  <li key={index}>
                    <p className="text-sm font-medium">{group.name}</p>
                    <p className="text-sm text-muted-foreground">{group.sets.join(", ")}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">No sets logged.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
