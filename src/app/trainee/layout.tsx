import { AppShell } from "@/components/app-shell";
import { requirePageRole } from "@/lib/auth";
import { countUnread } from "@/lib/services/notifications";

/** Everything under /trainee. Signed-out visitors go to /login; trainers go to /trainer. */
export default async function TraineeLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageRole("trainee");
  return (
    <AppShell profile={actor.profile} unread={await countUnread(actor)}>
      {children}
    </AppShell>
  );
}
