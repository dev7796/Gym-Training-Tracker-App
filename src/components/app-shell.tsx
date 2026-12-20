import { Dumbbell } from "lucide-react";
import Link from "next/link";
import { DesktopNav, MobileNav } from "@/components/app-nav";
import { BadgeCelebrationProvider } from "@/components/badge-celebration";
import { NotificationsProvider } from "@/components/notifications-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { UserMenu } from "@/components/user-menu";
import { publicEnv } from "@/lib/env";
import type { Profile } from "@/lib/types";

/**
 * The frame around every signed-in page: top bar, main area, and the
 * bottom tab bar on phones. Also mounts the two app-wide providers
 * (live notifications and badge celebrations).
 */
export function AppShell({
  profile,
  unread,
  children,
}: {
  profile: Profile;
  unread: number;
  children: React.ReactNode;
}) {
  return (
    <BadgeCelebrationProvider>
      <NotificationsProvider userId={profile.id} role={profile.role} initialUnread={unread}>
        <div className="flex min-h-dvh flex-col">
          <header className="pt-safe sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
            <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
              <Link href={`/${profile.role}`} className="flex items-center gap-2 font-semibold">
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Dumbbell className="size-4" aria-hidden />
                </span>
                {publicEnv.appName}
              </Link>
              <div className="ml-4 flex-1">
                <DesktopNav role={profile.role} />
              </div>
              <ThemeToggle />
              <UserMenu profile={profile} />
            </div>
          </header>

          {/* pb-24 keeps the last item clear of the phone tab bar */}
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-24 md:pb-10">{children}</main>

          <MobileNav role={profile.role} />
        </div>
      </NotificationsProvider>
    </BadgeCelebrationProvider>
  );
}
