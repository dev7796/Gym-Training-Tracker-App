import type { Metadata } from "next";
import { ClipboardList, Clock, UserX } from "lucide-react";
import Link from "next/link";
import { BadgeCard } from "@/components/badge-card";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { CancelRequestButton } from "@/components/trainee/cancel-request-button";
import { CheckInNotice } from "@/components/trainee/check-in-notice";
import { PlanCard } from "@/components/trainee/plan-card";
import { TrainerCard } from "@/components/trainee/trainer-card";
import { TrainerRequestCard } from "@/components/trainee/trainer-request-card";
import { Button } from "@/components/ui/button";
import { requirePageRole } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { listBadges } from "@/lib/services/badges";
import { listMeasurements } from "@/lib/services/measurements";
import { listPublishedPlans } from "@/lib/services/plans";
import { getMyTrainer } from "@/lib/services/roster";
import { getExerciseHistory } from "@/lib/services/sessions";
import { MEASUREMENT_INTERVAL_DAYS } from "@/lib/types";
import { daysSince } from "@/lib/units";

export const metadata: Metadata = { title: "My plan" };

/** The trainee home: their trainer, shared plans and recent badges. Read-only. */
export default async function TraineeHomePage() {
  const actor = await requirePageRole("trainee");
  const unitSystem = actor.profile.unit_system;
  const myTrainer = await getMyTrainer(actor);

  let content: React.ReactNode;

  if (!myTrainer) {
    content = (
      <TrainerRequestCard title="Pick your trainer" description="Choose a trainer to start your coaching." />
    );
  } else {
    const { link, trainer } = myTrainer;
    const trainerName = trainer?.full_name ?? "your trainer";

    if (link.status === "pending") {
      content = (
        <div className="space-y-4 rounded-xl border bg-card p-6 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Clock className="size-6" aria-hidden />
          </div>
          <div>
            <p className="font-medium">Waiting for {trainerName} to approve your request</p>
            <p className="mt-1 text-sm text-muted-foreground">Requested {formatDate(link.requested_at)}</p>
          </div>
          <div className="flex justify-center">
            <CancelRequestButton />
          </div>
        </div>
      );
    } else if (link.status === "declined") {
      content = (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {trainerName} could not take you on right now. You can choose another trainer below.
          </div>
          <TrainerRequestCard
            title="Choose another trainer"
            description="Send a new request to a trainer of your choice."
          />
        </div>
      );
    } else if (link.status === "archived") {
      content = (
        <EmptyState
          icon={UserX}
          title="Coaching ended"
          description={`Your coaching with ${trainerName} has ended. Contact your trainer if you would like to continue.`}
        />
      );
    } else {
      // Active relationship: load the plans, measurements and badges in parallel,
      // then the lift history for every exercise that appears in a shared plan.
      const [plans, measurements, badges] = await Promise.all([
        listPublishedPlans(actor, actor.userId),
        listMeasurements(actor, actor.userId),
        listBadges(actor, actor.userId, 3),
      ]);
      const exerciseIds = [
        ...new Set(plans.flatMap((plan) => plan.days.flatMap((day) => day.exercises.map((item) => item.exercise_id)))),
      ];
      const history = await getExerciseHistory(actor, actor.userId, exerciseIds);

      const lastMeasurement = measurements.at(-1) ?? null;
      const checkInDue = !lastMeasurement || daysSince(lastMeasurement.measured_at) >= MEASUREMENT_INTERVAL_DAYS;

      content = (
        <div className="space-y-6">
          {trainer ? <TrainerCard trainer={trainer} /> : null}
          {checkInDue ? <CheckInNotice /> : null}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Your plans</h2>
            {plans.length ? (
              <div className="space-y-4">
                {plans.map((plan) => (
                  <PlanCard key={plan.id} plan={plan} history={history} unitSystem={unitSystem} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No plan shared yet"
                description="Your trainer has not shared a plan yet. You will get a notification when they do."
              />
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Recent badges</h2>
              <Button asChild variant="link" size="sm">
                <Link href="/trainee/badges">See all</Link>
              </Button>
            </div>
            {badges.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {badges.map((badge) => (
                  <BadgeCard key={badge.id} badge={badge} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No badges yet. Keep training.</p>
            )}
          </section>
        </div>
      );
    }
  }

  return (
    <>
      <PageHeader title="My plan" description="Your trainer, your workouts and your latest badges." />
      {content}
    </>
  );
}
