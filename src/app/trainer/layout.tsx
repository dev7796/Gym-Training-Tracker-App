import { AppShell } from "@/components/app-shell";
import { requirePageRole } from "@/lib/auth";
import { countUnread } from "@/lib/services/notifications";

/** Everything under /trainer. Signed-out visitors go to /login; trainees go to /trainee. */
export default async function TrainerLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageRole("trainer");
  return (
    <AppShell profile={actor.profile} unread={await countUnread(actor)}>
      {children}
    </AppShell>
  );
}
