import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { initials } from "@/lib/format";
import type { Profile } from "@/lib/types";

/** Small read-only card for the trainee's current trainer. */
export function TrainerCard({
  trainer,
}: {
  trainer: Pick<Profile, "full_name" | "username" | "specialties">;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
      <Avatar className="size-11">
        <AvatarFallback>{initials(trainer.full_name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate font-medium">{trainer.full_name}</p>
        <p className="truncate text-xs text-muted-foreground">@{trainer.username}</p>
        {trainer.specialties ? (
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{trainer.specialties}</p>
        ) : null}
      </div>
    </div>
  );
}
