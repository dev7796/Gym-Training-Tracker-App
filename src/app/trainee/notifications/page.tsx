import type { Metadata } from "next";
import { NotificationList } from "@/components/notification-list";
import { PageHeader } from "@/components/page-header";
import { requirePageRole } from "@/lib/auth";
import { listNotifications } from "@/lib/services/notifications";

export const metadata: Metadata = { title: "Alerts" };

/** Trainee notifications: shared plans, badges, check-in reminders. */
export default async function TraineeNotificationsPage() {
  const actor = await requirePageRole("trainee");
  const notifications = await listNotifications(actor);

  return (
    <>
      <PageHeader title="Alerts" description="Shared plans, new badges and check-in reminders." />
      <NotificationList notifications={notifications} role="trainee" />
    </>
  );
}
