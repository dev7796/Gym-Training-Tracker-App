"use client";

import { Award } from "lucide-react";
import { useState } from "react";
import { BadgeGrid } from "@/components/badge-card";
import { EmptyState } from "@/components/empty-state";
import { BADGE_META } from "@/lib/badge-meta";
import type { Badge, BadgeType } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES: BadgeType[] = ["personal_record", "weight_loss", "body_fat", "streak"];

/** A filter chip showing a type's icon, label and count. */
function FilterChip({
  active,
  label,
  onClick,
  tint,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  tint?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm transition-colors",
        active ? "border-primary bg-primary/10 font-medium" : "hover:bg-muted",
      )}
    >
      {tint ? <span className={cn("size-2 rounded-full", tint)} aria-hidden /> : null}
      {label}
    </button>
  );
}

/**
 * The trainee's badge wall: a per-type summary that doubles as a filter,
 * then the matching badges newest first. Read-only.
 */
export function BadgesExplorer({ badges }: { badges: Badge[] }) {
  const [filter, setFilter] = useState<BadgeType | "all">("all");

  if (!badges.length) {
    return (
      <EmptyState
        icon={Award}
        title="No badges yet"
        description="Earn badges for a new max lift, every 2 kg lost or 1 point of body fat, and session streaks."
      />
    );
  }

  const shown = filter === "all" ? badges : badges.filter((badge) => badge.type === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <FilterChip active={filter === "all"} label={`All (${badges.length})`} onClick={() => setFilter("all")} />
        {TYPES.map((type) => {
          const count = badges.filter((badge) => badge.type === type).length;
          return (
            <FilterChip
              key={type}
              active={filter === type}
              label={`${BADGE_META[type].label} (${count})`}
              tint={BADGE_META[type].className}
              onClick={() => setFilter(type)}
            />
          );
        })}
      </div>

      {shown.length ? (
        <BadgeGrid badges={shown} />
      ) : (
        <p className="text-sm text-muted-foreground">No {BADGE_META[filter as BadgeType].label.toLowerCase()} badges yet.</p>
      )}
    </div>
  );
}
