"use client";

import { ChevronRight, Search, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { initials } from "@/lib/format";
import type { RosterEntry } from "@/lib/types";

/** The check-in chip text for an active trainee. */
function measuredLabel(entry: RosterEntry): string {
  if (!entry.last_measured_at) return "No measurements yet";
  return `Measured ${entry.days_since_measurement} days ago`;
}

/** Active trainees, each linking to their profile. Adds a search box past six trainees. */
export function ActiveRoster({ entries }: { entries: RosterEntry[] }) {
  const [query, setQuery] = useState("");
  const showSearch = entries.length > 6;

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter((entry) => entry.trainee.full_name.toLowerCase().includes(term));
  }, [entries, query]);

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Users className="size-5 text-muted-foreground" aria-hidden />
        <h2 className="text-lg font-semibold">Active trainees</h2>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No active trainees yet"
          description="Approve a pending request to start coaching someone."
        />
      ) : (
        <>
          {showSearch ? (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by name"
                aria-label="Search trainees by name"
                className="h-11 pl-8"
              />
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              No trainee matches “{query}”.
            </p>
          ) : (
            <ul className="space-y-2">
              {filtered.map((entry) => (
                <li key={entry.link.id}>
                  <Link
                    href={`/trainer/trainees/${entry.trainee.id}`}
                    className="flex min-h-11 items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-muted/50"
                  >
                    <Avatar>
                      {entry.trainee.avatar_url ? <AvatarImage src={entry.trainee.avatar_url} alt="" /> : null}
                      <AvatarFallback className="text-xs">{initials(entry.trainee.full_name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{entry.trainee.full_name}</p>
                      <p className="truncate text-sm text-muted-foreground">@{entry.trainee.username}</p>
                    </div>
                    <Badge
                      variant="secondary"
                      className={entry.measurement_due ? "border-warning/50 bg-warning/15 text-warning-text" : undefined}
                    >
                      {measuredLabel(entry)}
                    </Badge>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
