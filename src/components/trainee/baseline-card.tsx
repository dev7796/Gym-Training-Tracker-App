import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TraineeDetails, UnitSystem } from "@/lib/types";
import { formatLength, formatWeight } from "@/lib/units";

/** Read-only baseline the trainer recorded. Renders nothing when empty. */
export function BaselineCard({ details, unitSystem }: { details: TraineeDetails; unitSystem: UnitSystem }) {
  const stats: { label: string; value: string }[] = [];
  if (details.height_cm !== null) stats.push({ label: "Height", value: formatLength(details.height_cm, unitSystem) });
  if (details.target_weight_kg !== null) {
    stats.push({ label: "Target weight", value: formatWeight(details.target_weight_kg, unitSystem) });
  }

  const notes: { label: string; value: string }[] = [];
  if (details.fitness_goals) notes.push({ label: "Goals", value: details.fitness_goals });
  if (details.injury_notes) notes.push({ label: "Injuries", value: details.injury_notes });
  if (details.equipment_notes) notes.push({ label: "Equipment", value: details.equipment_notes });

  if (!stats.length && !notes.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Baseline</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {stats.length ? (
          <div className="grid grid-cols-2 gap-3">
            {stats.map((stat) => (
              <div key={stat.label}>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="font-medium">{stat.value}</p>
              </div>
            ))}
          </div>
        ) : null}
        {notes.map((note) => (
          <div key={note.label}>
            <p className="text-xs text-muted-foreground">{note.label}</p>
            <p className="text-sm whitespace-pre-wrap">{note.value}</p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
