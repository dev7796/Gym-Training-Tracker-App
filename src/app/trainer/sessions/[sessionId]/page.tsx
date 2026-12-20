import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orNotFound } from "@/components/builder/page-guards";
import { PageHeader } from "@/components/page-header";
import { SessionTracker } from "@/components/session/session-tracker";
import { Badge } from "@/components/ui/badge";
import { requirePageRole } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { listExercises } from "@/lib/services/exercises";
import { getSessionView } from "@/lib/services/sessions";
import { idSchema } from "@/lib/validation";

export const metadata: Metadata = { title: "Live session" };

/** Trainer-only live session tracker, used on a phone in the gym. */
export default async function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const actor = await requirePageRole("trainer");
  const { sessionId } = await params;
  if (!idSchema.safeParse(sessionId).success) notFound();

  const [view, allExercises] = await Promise.all([
    orNotFound(getSessionView(actor, sessionId)),
    listExercises(actor),
  ]);

  const completed = Boolean(view.session.completed_at);
  const dayTitle = view.day?.title ?? "Free session";

  return (
    <>
      <PageHeader
        title={view.trainee.full_name}
        description={`${dayTitle} · started ${formatDateTime(view.session.started_at)}`}
        back={{ href: `/trainer/trainees/${view.session.trainee_id}`, label: view.trainee.full_name }}
      >
        {completed ? <Badge>Completed</Badge> : <Badge variant="secondary">In progress</Badge>}
      </PageHeader>

      <SessionTracker
        sessionId={view.session.id}
        traineeId={view.session.trainee_id}
        completed={completed}
        day={view.day}
        logs={view.logs}
        exercises={view.exercises}
        history={view.history}
        allExercises={allExercises}
        unitSystem={actor.profile.unit_system}
        initialNotes={view.session.notes}
      />
    </>
  );
}
