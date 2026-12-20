"use client";

import { Bell, CalendarClock, Check, ClipboardList, Trash2, Trophy, UserPlus, UserX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { deleteNotificationAction, markNotificationsReadAction } from "@/actions/account";
import { respondToLinkAction } from "@/actions/roster";
import { EmptyState } from "@/components/empty-state";
import { useNotifications } from "@/components/notifications-provider";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { timeAgo } from "@/lib/format";
import type { AppNotification, NotificationType, UserRole } from "@/lib/types";
import { cn } from "@/lib/utils";

const ICONS: Record<NotificationType, LucideIcon> = {
  trainee_signup: UserPlus,
  link_approved: Check,
  link_declined: UserX,
  plan_published: ClipboardList,
  measurement_due: CalendarClock,
  badge_awarded: Trophy,
};

/** Where tapping a notification takes you. */
function linkFor(notification: AppNotification, role: UserRole): string | null {
  const traineeId = typeof notification.data.trainee_id === "string" ? notification.data.trainee_id : null;
  if (role === "trainer") {
    if (notification.type === "trainee_signup") return null; // handled by the Approve / Decline buttons
    return traineeId ? `/trainer/trainees/${traineeId}` : "/trainer";
  }
  switch (notification.type) {
    case "plan_published":
    case "link_approved":
    case "link_declined":
      return "/trainee";
    case "badge_awarded":
      return "/trainee/badges";
    case "measurement_due":
      return "/trainee/progress";
    default:
      return null;
  }
}

/**
 * The notification center, for both roles.
 * For a trainer, a "new trainee" notification carries Approve and Decline
 * buttons while that request is still pending.
 */
export function NotificationList({
  notifications,
  role,
  pendingLinkIds = [],
}: {
  notifications: AppNotification[];
  role: UserRole;
  /** Link ids that still wait for the trainer's answer. */
  pendingLinkIds?: string[];
}) {
  const { setUnread } = useNotifications();
  const unreadCount = notifications.filter((item) => !item.read_at).length;

  const markRead = useAction(markNotificationsReadAction);
  const remove = useAction(deleteNotificationAction);
  const respond = useAction(respondToLinkAction);
  const busy = markRead.pending || remove.pending || respond.pending;

  if (!notifications.length) {
    return (
      <EmptyState
        icon={Bell}
        title="No notifications yet"
        description={
          role === "trainer"
            ? "New trainee requests, badges and measurement reminders show up here."
            : "Shared plans, badges and reminders show up here."
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{unreadCount ? `${unreadCount} unread` : "All caught up"}</p>
        <Button
          variant="ghost"
          size="sm"
          disabled={!unreadCount || busy}
          onClick={async () => {
            const result = await markRead.run({});
            if (result.ok) setUnread(0);
          }}
        >
          <Check /> Mark all read
        </Button>
      </div>

      <ul className="space-y-2">
        {notifications.map((notification) => {
          const Icon = ICONS[notification.type] ?? Bell;
          const href = linkFor(notification, role);
          const linkId = typeof notification.data.link_id === "string" ? notification.data.link_id : null;
          const canAnswer =
            role === "trainer" && notification.type === "trainee_signup" && linkId && pendingLinkIds.includes(linkId);
          const unread = !notification.read_at;

          const body = (
            <>
              <p className="text-sm font-medium">{notification.title}</p>
              {notification.body ? <p className="text-sm text-muted-foreground">{notification.body}</p> : null}
              <p className="mt-1 text-xs text-muted-foreground">{timeAgo(notification.created_at)}</p>
            </>
          );

          return (
            <li
              key={notification.id}
              className={cn("flex gap-3 rounded-xl border bg-card p-3", unread && "border-primary/40 bg-primary/5")}
            >
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
                <Icon className="size-4" aria-hidden />
              </span>

              <div className="min-w-0 flex-1">
                {href ? (
                  <Link
                    href={href}
                    className="block rounded-md hover:underline"
                    onClick={() => unread && void markRead.run({ notificationId: notification.id })}
                  >
                    {body}
                  </Link>
                ) : (
                  body
                )}

                {canAnswer ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        const result = await respond.run({ linkId, decision: "active" });
                        if (result.ok) void markRead.run({ notificationId: notification.id });
                      }}
                    >
                      <Check /> Approve / Onboard
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        const result = await respond.run({ linkId, decision: "declined" });
                        if (result.ok) void markRead.run({ notificationId: notification.id });
                      }}
                    >
                      Decline
                    </Button>
                  </div>
                ) : null}
              </div>

              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Dismiss notification"
                disabled={busy}
                onClick={() => void remove.run({ notificationId: notification.id })}
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
