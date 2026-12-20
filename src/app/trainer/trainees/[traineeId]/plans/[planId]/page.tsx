import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PlanBuilder } from "@/components/builder/plan-builder";
import { PlanHeaderActions } from "@/components/builder/plan-header-actions";
import { orNotFound } from "@/components/builder/page-guards";
import { requirePageRole } from "@/lib/auth";
import { listExercises } from "@/lib/services/exercises";
import { getPlan } from "@/lib/services/plans";
import { getTraineeForTrainer } from "@/lib/services/roster";
import { idSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Plan builder" };

/** Trainer-only workout plan builder for one plan. */
export default async function PlanBuilderPage({
  params,
}: {
  params: Promise<{ traineeId: string; planId: string }>;
}) {
  const actor = await requirePageRole("trainer");
  const { traineeId, planId } = await params;
  if (!idSchema.safeParse(traineeId).success || !idSchema.safeParse(planId).success) notFound();

  const [plan, overview, exercises] = await Promise.all([
    orNotFound(getPlan(actor, planId)),
    orNotFound(getTraineeForTrainer(actor, traineeId)),
    listExercises(actor),
  ]);

  // The plan must belong to this trainee, not just exist.
  if (plan.trainee_id !== traineeId) notFound();

  const traineeName = overview.trainee.full_name;

  return (
    <>
      <PageHeader
        title={plan.title}
        back={{ href: `/trainer/trainees/${traineeId}`, label: traineeName }}
      >
        <PlanHeaderActions plan={plan} traineeId={traineeId} />
      </PageHeader>
      <PlanBuilder plan={plan} traineeName={traineeName} exercises={exercises} />
    </>
  );
}
