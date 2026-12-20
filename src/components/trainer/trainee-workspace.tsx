"use client";

import { Award, Play, Plus, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { BadgeGrid } from "@/components/badge-card";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { MeasurementsTab } from "@/components/trainer/measurements-tab";
import { NewPlanDialog } from "@/components/trainer/new-plan-dialog";
import { OverviewTab } from "@/components/trainer/overview-tab";
import { PlansTab } from "@/components/trainer/plans-tab";
import { SessionsTab } from "@/components/trainer/sessions-tab";
import { StartSessionDialog } from "@/components/trainer/start-session-dialog";
import type { SessionSummary } from "@/components/trainer/types";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MEASUREMENT_INTERVAL_DAYS,
  type Badge,
  type Measurement,
  type Profile,
  type TraineeDetails,
  type TrainerTraineeLink,
  type UnitSystem,
  type WorkoutPlanFull,
} from "@/lib/types";
import { daysSince } from "@/lib/units";

/** The whole trainee profile: header actions, the due banner, and five tabs. */
export function TraineeWorkspace({
  traineeId,
  unitSystem,
  link,
  trainee,
  details,
  measurements,
  badges,
  plans,
  sessions,
}: {
  traineeId: string;
  unitSystem: UnitSystem;
  link: TrainerTraineeLink;
  trainee: Profile;
  details: TraineeDetails | null;
  measurements: Measurement[];
  badges: Badge[];
  plans: WorkoutPlanFull[];
  sessions: SessionSummary[];
}) {
  // The header buttons and the tab buttons open the same two dialogs.
  const [startOpen, setStartOpen] = useState(false);
  const [newPlanOpen, setNewPlanOpen] = useState(false);

  // Due 14+ days after the last measurement, or after joining when there are none.
  const lastMeasuredAt = measurements[measurements.length - 1]?.measured_at ?? null;
  const sinceDays = daysSince(lastMeasuredAt ?? link.responded_at ?? link.requested_at);
  const due = sinceDays >= MEASUREMENT_INTERVAL_DAYS;

  return (
    <>
      <PageHeader title={trainee.full_name} back={{ href: "/trainer", label: "Roster" }}>
        <Button size="lg" variant="outline" onClick={() => setStartOpen(true)}>
          <Play /> Start session
        </Button>
        <Button size="lg" onClick={() => setNewPlanOpen(true)}>
          <Plus /> New plan
        </Button>
      </PageHeader>

      {due ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-warning/50 bg-warning/15 p-3 text-sm">
          <TriangleAlert className="size-5 shrink-0 text-warning-text" aria-hidden />
          <p>
            Check-in due — {sinceDays} days since the {lastMeasuredAt ? "last measurement" : "trainee joined"}. Record one
            on the Measurements tab.
          </p>
        </div>
      ) : null}

      <Tabs defaultValue="overview">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="w-max">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="measurements">Measurements</TabsTrigger>
            <TabsTrigger value="plans">Plans</TabsTrigger>
            <TabsTrigger value="sessions">Sessions</TabsTrigger>
            <TabsTrigger value="badges">Badges</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="pt-4">
          <OverviewTab
            traineeId={traineeId}
            unitSystem={unitSystem}
            link={link}
            details={details}
            measurements={measurements}
            badgeCount={badges.length}
          />
        </TabsContent>

        <TabsContent value="measurements" className="pt-4">
          <MeasurementsTab traineeId={traineeId} unitSystem={unitSystem} measurements={measurements} />
        </TabsContent>

        <TabsContent value="plans" className="pt-4">
          <PlansTab traineeId={traineeId} plans={plans} onNewPlan={() => setNewPlanOpen(true)} />
        </TabsContent>

        <TabsContent value="sessions" className="pt-4">
          <SessionsTab sessions={sessions} unitSystem={unitSystem} onStartSession={() => setStartOpen(true)} />
        </TabsContent>

        <TabsContent value="badges" className="pt-4">
          {badges.length > 0 ? (
            <BadgeGrid badges={badges} />
          ) : (
            <EmptyState
              icon={Award}
              title="No badges yet"
              description="Badges are earned for personal records, weight milestones and training streaks."
            />
          )}
        </TabsContent>
      </Tabs>

      <StartSessionDialog open={startOpen} onOpenChange={setStartOpen} traineeId={traineeId} plans={plans} />
      <NewPlanDialog open={newPlanOpen} onOpenChange={setNewPlanOpen} traineeId={traineeId} />
    </>
  );
}
