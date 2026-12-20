"use client";

import { Check, UserPlus } from "lucide-react";
import { respondToLinkAction } from "@/actions/roster";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { initials } from "@/lib/format";
import { useAction } from "@/hooks/use-action";
import { timeAgo } from "@/lib/format";
import type { RosterEntry } from "@/lib/types";

/** One pending request row with its own pending state, so buttons disable independently. */
function PendingRow({ entry }: { entry: RosterEntry }) {
  const respond = useAction(respondToLinkAction);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
      <Avatar>
        <AvatarFallback className="text-xs">{initials(entry.trainee.full_name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{entry.trainee.full_name}</p>
        <p className="truncate text-sm text-muted-foreground">
          @{entry.trainee.username} · asked {timeAgo(entry.link.requested_at)}
        </p>
      </div>
      <div className="flex w-full gap-2 sm:w-auto">
        <Button
          size="lg"
          className="flex-1 sm:flex-none"
          disabled={respond.pending}
          onClick={() => void respond.run({ linkId: entry.link.id, decision: "active" })}
        >
          <Check /> {respond.pending ? "Working..." : "Approve / Onboard"}
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="flex-1 sm:flex-none"
          disabled={respond.pending}
          onClick={() => void respond.run({ linkId: entry.link.id, decision: "declined" })}
        >
          Decline
        </Button>
      </div>
    </li>
  );
}

/** Trainees who have asked to join. Not clickable through to a profile until approved. */
export function PendingRequests({ entries }: { entries: RosterEntry[] }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <UserPlus className="size-5 text-muted-foreground" aria-hidden />
        <h2 className="text-lg font-semibold">Pending requests</h2>
      </div>
      <ul className="space-y-2">
        {entries.map((entry) => (
          <PendingRow key={entry.link.id} entry={entry} />
        ))}
      </ul>
    </section>
  );
}
