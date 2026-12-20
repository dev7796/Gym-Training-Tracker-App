"use client";

import { Bell, ChartLine, ClipboardList, Dumbbell, Trophy, UserRound, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useNotifications } from "@/components/notifications-provider";
import type { UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shows the unread dot. */
  alerts?: boolean;
}

/** The main menu for each role. Add a page here and it appears on desktop and mobile. */
export const NAV_ITEMS: Record<UserRole, NavItem[]> = {
  trainer: [
    { href: "/trainer", label: "Roster", icon: Users },
    { href: "/trainer/exercises", label: "Exercises", icon: Dumbbell },
    { href: "/trainer/notifications", label: "Alerts", icon: Bell, alerts: true },
    { href: "/trainer/account", label: "Account", icon: UserRound },
  ],
  trainee: [
    { href: "/trainee", label: "My plan", icon: ClipboardList },
    { href: "/trainee/progress", label: "Progress", icon: ChartLine },
    { href: "/trainee/badges", label: "Badges", icon: Trophy },
    { href: "/trainee/notifications", label: "Alerts", icon: Bell, alerts: true },
    { href: "/trainee/account", label: "Account", icon: UserRound },
  ],
};

function useIsActive() {
  const pathname = usePathname();
  return (href: string) =>
    href === "/trainer" || href === "/trainee"
      ? pathname === href || pathname.startsWith(`${href}/trainees`) || pathname.startsWith(`${href}/sessions`)
      : pathname === href || pathname.startsWith(`${href}/`);
}

function UnreadDot({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -top-1 -right-2 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
      {count > 9 ? "9+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

/** Top bar links. Hidden on phones, where the bottom bar is used instead. */
export function DesktopNav({ role }: { role: UserRole }) {
  const isActive = useIsActive();
  const { unread } = useNotifications();
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      {NAV_ITEMS[role].map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item.href) ? "page" : undefined}
          className={cn(
            "relative rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            isActive(item.href) && "bg-muted text-foreground",
          )}
        >
          <span className="relative">
            {item.label}
            {item.alerts ? <UnreadDot count={unread} /> : null}
          </span>
        </Link>
      ))}
    </nav>
  );
}

/** Thumb-reach tab bar fixed to the bottom on phones. */
export function MobileNav({ role }: { role: UserRole }) {
  const isActive = useIsActive();
  const { unread } = useNotifications();
  const items = NAV_ITEMS[role];
  return (
    <nav
      aria-label="Main"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted-foreground",
                  active && "text-primary",
                )}
              >
                <span className="relative">
                  <item.icon className="size-5" aria-hidden />
                  {item.alerts ? <UnreadDot count={unread} /> : null}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
