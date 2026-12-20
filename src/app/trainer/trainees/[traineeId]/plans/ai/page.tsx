import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AiPlanGenerator } from "@/components/builder/ai-plan-generator";
import { orNotFound } from "@/components/builder/page-guards";
import { PageHeader } from "@/components/page-header";
import { requirePageRole } from "@/lib/auth";
import { listExercises } from "@/lib/services/exercises";
import { listMeasurements } from "@/lib/services/measurements";
import { getTraineeForTrainer } from "@/lib/services/roster";
import { idSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "AI plan generator" };

/** Trainer-only AI workout plan generator for one trainee. */
export default async function AiPlanPage({ params }: { params: Promise<{ traineeId: string }> }) {
  const actor = await requirePageRole("trainer");
  const { traineeId } = await params;
  if (!idSchema.safeParse(traineeId).success) notFound();

  const [overview, measurements, exercises] = await Promise.all([
    orNotFound(getTraineeForTrainer(actor, traineeId)),
    orNotFound(listMeasurements(actor, traineeId)),
    listExercises(actor),
  ]);

  const latest = measurements.at(-1) ?? null;
  const details = overview.details;

  return (
    <>
      <PageHeader
        title="AI plan generator"
        description={`Draft a plan for ${overview.trainee.full_name}. You review and edit before anything is shared.`}
        back={{ href: `/trainer/trainees/${traineeId}`, label: overview.trainee.full_name }}
      />
      <AiPlanGenerator
        traineeId={traineeId}
        traineeName={overview.trainee.full_name}
        unitSystem={actor.profile.unit_system}
        exercises={exercises}
        facts={{
          heightCm: details?.height_cm ?? null,
          weightKg: latest?.weight_kg ?? null,
          bodyFatPct: latest?.body_fat_pct ?? null,
          goals: details?.fitness_goals ?? null,
          injuries: details?.injury_notes ?? null,
          equipment: details?.equipment_notes ?? null,
        }}
      />
    </>
  );
}
