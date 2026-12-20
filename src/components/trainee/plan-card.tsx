import { PlanView } from "@/components/trainee/plan-view";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { ExerciseHistory, UnitSystem, WorkoutPlanFull } from "@/lib/types";

/** A shared plan: its title, notes and shared date, then the day-wise view. */
export function PlanCard({
  plan,
  history,
  unitSystem,
}: {
  plan: WorkoutPlanFull;
  history: Record<string, ExerciseHistory>;
  unitSystem: UnitSystem;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{plan.title}</CardTitle>
        {plan.notes ? <p className="text-sm text-muted-foreground">{plan.notes}</p> : null}
        <p className="text-xs text-muted-foreground">
          Shared {formatDate(plan.published_at ?? plan.updated_at)}
        </p>
      </CardHeader>
      <CardContent>
        <PlanView plan={plan} history={history} unitSystem={unitSystem} />
      </CardContent>
    </Card>
  );
}
