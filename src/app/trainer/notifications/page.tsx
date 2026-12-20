import type { Metadata } from "next";
import { NotificationList } from "@/components/notification-list";
import { PageHeader } from "@/components/page-header";
import { requirePageRole } from "@/lib/auth";
import { listNotifications } from "@/lib/services/notifications";
import { listRoster } from "@/lib/services/roster";

export const metadata: Metadata = { title: "Alerts" };

/** Trainer notification center: new trainee requests (with Approve / Decline), badges, reminders. */
export default async function TrainerNotificationsPage() {
  const actor = await requirePageRole("trainer");
  const [notifications, roster] = await Promise.all([listNotifications(actor), listRoster(actor)]);
  const pendingLinkIds = roster.filter((entry) => entry.link.status === "pending").map((entry) => entry.link.id);

  return (
    <>
      <PageHeader title="Alerts" description="Trainee requests, badges and measurement reminders." />
      <NotificationList notifications={notifications} role="trainer" pendingLinkIds={pendingLinkIds} />
    </>
  );
}
