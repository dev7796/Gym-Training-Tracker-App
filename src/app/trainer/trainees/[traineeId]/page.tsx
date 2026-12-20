import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TraineeWorkspace } from "@/components/trainer/trainee-workspace";
import { requirePageRole } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { listBadges } from "@/lib/services/badges";
import { listMeasurements } from "@/lib/services/measurements";
import { listPlansFull } from "@/lib/services/plans";
import { getTraineeForTrainer } from "@/lib/services/roster";
import { listSessions } from "@/lib/services/sessions";
import { idSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Trainee" };

/** One trainee's full profile: overview, measurements, plans, sessions and badges. */
export default async function TraineeProfilePage({ params }: { params: Promise<{ traineeId: string }> }) {
  const actor = await requirePageRole("trainer");
  const { traineeId } = await params;
  if (!idSchema.safeParse(traineeId).success) notFound();

  let overview;
  try {
    overview = await getTraineeForTrainer(actor, traineeId);
  } catch (error) {
    if (error instanceof AppError && (error.status === 403 || error.status === 404)) notFound();
    throw error;
  }

  // The trainer's own unit system drives every input and display on this page.
  const unitSystem = actor.profile.unit_system;
  const [measurements, badges, plans, sessions] = await Promise.all([
    listMeasurements(actor, traineeId),
    listBadges(actor, traineeId),
    listPlansFull(actor, traineeId),
    listSessions(actor, traineeId),
  ]);

  return (
    <TraineeWorkspace
      traineeId={traineeId}
      unitSystem={unitSystem}
      link={overview.link}
      trainee={overview.trainee}
      details={overview.details}
      measurements={measurements}
      badges={badges}
      plans={plans}
      sessions={sessions}
    />
  );
}
