import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** One compact metric tile used on the progress page. Read-only. */
export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  /** "down" tints the hint green (good), "up" tints it amber/red. */
  tone?: "default" | "up" | "down";
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{label}</p>
        {Icon ? <Icon className="size-4 text-muted-foreground" aria-hidden /> : null}
      </div>
      <p className="mt-1 text-xl font-semibold tracking-tight">{value}</p>
      {hint ? (
        <p
          className={cn(
            "mt-0.5 text-xs text-muted-foreground",
            tone === "down" && "text-primary",
            tone === "up" && "text-destructive",
          )}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}
