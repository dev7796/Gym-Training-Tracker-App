import { Plus } from "lucide-react";
import type { Metadata } from "next";
import { ExerciseFormDialog } from "@/components/builder/exercise-form-dialog";
import { ExerciseLibrary } from "@/components/builder/exercise-library";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { requirePageRole } from "@/lib/auth";
import { listExercises } from "@/lib/services/exercises";

export const metadata: Metadata = { title: "Exercises" };

/** Trainer-only exercise library: the global list plus the trainer's own. */
export default async function ExercisesPage() {
  const actor = await requirePageRole("trainer");
  const exercises = await listExercises(actor);

  return (
    <>
      <PageHeader title="Exercises" description="Browse the library and add your own.">
        <ExerciseFormDialog
          mode="create"
          trigger={
            <Button>
              <Plus /> Add custom exercise
            </Button>
          }
        />
      </PageHeader>
      <ExerciseLibrary exercises={exercises} trainerId={actor.userId} />
    </>
  );
}
