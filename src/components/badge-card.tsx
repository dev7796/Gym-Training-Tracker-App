import { badgeMeta } from "@/lib/badge-meta";
import { formatDate } from "@/lib/format";
import type { Badge } from "@/lib/types";

/** One earned badge: icon, title, what it was for, and the date. */
export function BadgeCard({ badge }: { badge: Pick<Badge, "type" | "title" | "description" | "awarded_at"> }) {
  const meta = badgeMeta(badge.type);
  const Icon = meta.icon;
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${meta.className}`}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{badge.title}</p>
        {badge.description ? <p className="line-clamp-2 text-xs text-muted-foreground">{badge.description}</p> : null}
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {meta.label} · {formatDate(badge.awarded_at)}
        </p>
      </div>
    </div>
  );
}

/** A responsive grid of badges, newest first. */
export function BadgeGrid({ badges }: { badges: Badge[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {badges.map((badge) => (
        <BadgeCard key={badge.id} badge={badge} />
      ))}
    </div>
  );
}
