import { Activity, Dumbbell, Footprints, HeartPulse, PersonStanding, Shield, Zap, type LucideIcon } from "lucide-react";
import type { Exercise, MuscleCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Icon and tint per muscle group. Used when an exercise has no picture. */
export const CATEGORY_STYLE: Record<MuscleCategory, { icon: LucideIcon; className: string }> = {
  chest: { icon: Shield, className: "bg-rose-500/15 text-rose-600 dark:text-rose-400" },
  arms: { icon: Dumbbell, className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  legs: { icon: Footprints, className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  back: { icon: PersonStanding, className: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
  shoulders: { icon: Zap, className: "bg-violet-500/15 text-violet-600 dark:text-violet-400" },
  core: { icon: Activity, className: "bg-orange-500/15 text-orange-600 dark:text-orange-400" },
  cardio: { icon: HeartPulse, className: "bg-red-500/15 text-red-600 dark:text-red-400" },
};

/**
 * Square thumbnail for an exercise. Shows its picture when it has one,
 * otherwise a tinted tile with the muscle-group icon.
 *
 * A plain <img> on purpose: pictures can come from any https host a
 * trainer pastes, and next/image would need every host allow-listed.
 */
export function ExerciseImage({
  exercise,
  className,
}: {
  exercise: Pick<Exercise, "name" | "category" | "image_url">;
  className?: string;
}) {
  const style = CATEGORY_STYLE[exercise.category] ?? CATEGORY_STYLE.core;
  const Icon = style.icon;

  if (exercise.image_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={exercise.image_url}
        alt={exercise.name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={cn("size-14 shrink-0 rounded-lg bg-muted object-cover", className)}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={`${exercise.name} (${exercise.category})`}
      className={cn("flex size-14 shrink-0 items-center justify-center rounded-lg", style.className, className)}
    >
      <Icon className="size-1/2" aria-hidden />
    </span>
  );
}
