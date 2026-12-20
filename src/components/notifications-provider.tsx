"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useCelebrate } from "@/components/badge-celebration";
import { useRealtimeNotifications } from "@/hooks/use-realtime-notifications";
import type { AppNotification, UserRole } from "@/lib/types";

interface NotificationsState {
  unread: number;
  /** Bumps every time a notification arrives. Lists use it to refetch. */
  version: number;
  setUnread: (count: number) => void;
}

const NotificationsContext = createContext<NotificationsState>({ unread: 0, version: 0, setUnread: () => {} });

export function useNotifications() {
  return useContext(NotificationsContext);
}

/**
 * Holds the unread count for the whole signed-in area and listens for new
 * notifications in real time. On arrival it shows a toast, refreshes the
 * current page's data, and (for a trainee) opens the badge celebration.
 */
export function NotificationsProvider({
  userId,
  role,
  initialUnread,
  children,
}: {
  userId: string;
  role: UserRole;
  initialUnread: number;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const celebrate = useCelebrate();
  const [unread, setUnread] = useState(initialUnread);
  const [version, setVersion] = useState(0);

  // The server re-renders the layout after actions; keep the count in step.
  useEffect(() => setUnread(initialUnread), [initialUnread]);

  const onInsert = useCallback(
    (notification: AppNotification) => {
      setUnread((count) => count + 1);
      setVersion((value) => value + 1);

      const badgeType = notification.data?.badge_type;
      if (notification.type === "badge_awarded" && role === "trainee" && typeof badgeType === "string") {
        // The trainee was not in the room when the trainer logged it: celebrate here.
        celebrate([
          {
            type: badgeType,
            title: notification.title.replace(/^Badge unlocked:\s*/, ""),
            description: notification.body,
          },
        ]);
      } else {
        toast(notification.title, { description: notification.body ?? undefined });
      }
      router.refresh();
    },
    [celebrate, role, router],
  );

  useRealtimeNotifications(userId, onInsert);

  const value = useMemo(() => ({ unread, version, setUnread }), [unread, version]);
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}
