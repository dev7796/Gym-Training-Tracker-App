import type { Metadata } from "next";
import { CalendarClock, Scale, TrendingDown, TrendingUp } from "lucide-react";
import { MeasurementCharts } from "@/components/measurement-charts";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { BaselineCard } from "@/components/trainee/baseline-card";
import { MeasurementHistoryTable } from "@/components/trainee/measurement-history-table";
import { StatTile } from "@/components/trainee/stat-tile";
import { WorkoutHistory } from "@/components/trainee/workout-history";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageRole } from "@/lib/auth";
import { listMeasurements } from "@/lib/services/measurements";
import { getTraineeDetails } from "@/lib/services/roster";
import { listSessions } from "@/lib/services/sessions";
import { daysSince, formatWeight } from "@/lib/units";

export const metadata: Metadata = { title: "Progress" };

/** The trainee's progress: stats, baseline, charts, measurement and workout history. Read-only. */
export default async function TraineeProgressPage() {
  const actor = await requirePageRole("trainee");
  const unitSystem = actor.profile.unit_system;

  const [measurements, details, sessions] = await Promise.all([
    listMeasurements(actor, actor.userId),
    getTraineeDetails(actor, actor.userId),
    listSessions(actor, actor.userId, 20),
  ]);

  const latest = measurements.at(-1) ?? null;
  const withWeight = measurements.filter((row) => row.weight_kg !== null);
  const firstWeight = withWeight[0] ?? null;
  const latestWeight = withWeight.at(-1) ?? null;
  const delta =
    firstWeight && latestWeight ? Number(latestWeight.weight_kg) - Number(firstWeight.weight_kg) : null;

  return (
    <>
      <PageHeader title="Progress" description="Your measurements and training history." />

      <div className="space-y-6">
        {measurements.length ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Current weight" value={formatWeight(latestWeight?.weight_kg ?? null, unitSystem)} icon={Scale} />
            <StatTile
              label="Body fat"
              value={latest?.body_fat_pct != null ? `${latest.body_fat_pct}%` : "–"}
            />
            <StatTile
              label="Change in weight"
              value={
                delta === null
                  ? "–"
                  : `${delta < 0 ? "−" : delta > 0 ? "+" : ""}${formatWeight(Math.abs(delta), unitSystem)}`
              }
              hint="since your first check-in"
              tone={delta === null || delta === 0 ? "default" : delta < 0 ? "down" : "up"}
              icon={delta !== null && delta > 0 ? TrendingUp : TrendingDown}
            />
            <StatTile
              label="Last check-in"
              value={latest ? `${daysSince(latest.measured_at)} days ago` : "–"}
              icon={CalendarClock}
            />
          </div>
        ) : null}

        {details ? <BaselineCard details={details} unitSystem={unitSystem} /> : null}

        <Card>
          <CardHeader>
            <CardTitle>Bi-weekly metrics</CardTitle>
          </CardHeader>
          <CardContent>
            <MeasurementCharts measurements={measurements} unitSystem={unitSystem} />
          </CardContent>
        </Card>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Measurement history</h2>
          {measurements.length ? (
            <div className="rounded-xl border bg-card p-1">
              <MeasurementHistoryTable measurements={measurements} unitSystem={unitSystem} />
            </div>
          ) : (
            <EmptyState
              icon={CalendarClock}
              title="No measurements yet"
              description="Your trainer records these at each check-in."
            />
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Workout history</h2>
          <WorkoutHistory sessions={sessions} unitSystem={unitSystem} />
        </section>
      </div>
    </>
  );
}
