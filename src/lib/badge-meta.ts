import { Flame, Percent, TrendingDown, Trophy, type LucideIcon } from "lucide-react";
import type { BadgeType } from "./types";

/** Icon, label and color for each kind of badge. One place, used everywhere. */
export const BADGE_META: Record<BadgeType, { label: string; icon: LucideIcon; className: string }> = {
  personal_record: {
    label: "Personal record",
    icon: Trophy,
    className: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
  weight_loss: {
    label: "Weight milestone",
    icon: TrendingDown,
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  body_fat: {
    label: "Body recomp",
    icon: Percent,
    className: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  },
  streak: {
    label: "Consistency streak",
    icon: Flame,
    className: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  },
};

export function badgeMeta(type: string) {
  return BADGE_META[type as BadgeType] ?? BADGE_META.personal_record;
}
