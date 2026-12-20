import type { Metadata } from "next";
import { CalendarClock, TriangleAlert, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { ActiveRoster } from "@/components/trainer/active-roster";
import { PendingRequests } from "@/components/trainer/pending-requests";
import { RosterEmpty } from "@/components/trainer/roster-empty";
import { requirePageRole } from "@/lib/auth";
import { listRoster } from "@/lib/services/roster";

export const metadata: Metadata = { title: "Roster" };

/** One stat tile: a count with a label. */
function StatTile({ icon: Icon, value, label, tone = "default" }: { icon: typeof Users; value: number; label: string; tone?: "default" | "warning" }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
      <span
        className={
          tone === "warning"
            ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-warning text-warning-foreground"
            : "flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
        }
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-2xl font-semibold leading-none tabular-nums">{value}</p>
        <p className="mt-1 text-sm text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

/** Trainer home: roster overview, pending requests and the measurement-reminder banner. */
export default async function TrainerRosterPage() {
  const actor = await requirePageRole("trainer");
  const roster = await listRoster(actor);

  const active = roster.filter((entry) => entry.link.status === "active");
  const pending = roster.filter((entry) => entry.link.status === "pending");
  const due = active.filter((entry) => entry.measurement_due);

  return (
    <>
      <PageHeader title="Roster" description="Your trainees, requests and check-in reminders." />

      {roster.length === 0 ? (
        <RosterEmpty inviteCode={actor.profile.invite_code} username={actor.profile.username} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile icon={Users} value={active.length} label="Active trainees" />
            <StatTile icon={UserPlus} value={pending.length} label="Pending requests" />
            <StatTile icon={CalendarClock} value={due.length} label="Measurements due" tone={due.length ? "warning" : "default"} />
          </div>

          {due.length > 0 ? (
            <section className="rounded-xl border border-warning/50 bg-warning/15 p-4">
              <div className="flex items-center gap-2">
                <TriangleAlert className="size-5 shrink-0 text-warning-text" aria-hidden />
                <h2 className="text-sm font-semibold">Check-ins due</h2>
                <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-warning px-1.5 text-xs font-semibold text-warning-foreground tabular-nums">
                  {due.length}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">These trainees have gone 14+ days without a measurement.</p>
              <ul className="mt-3 space-y-1.5">
                {due.map((entry) => (
                  <li key={entry.link.id}>
                    <Link
                      href={`/trainer/trainees/${entry.trainee.id}`}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 hover:bg-warning/20"
                    >
                      <span className="truncate font-medium">{entry.trainee.full_name}</span>
                      <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                        {entry.days_since_measurement} days since last check-in
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {pending.length > 0 ? <PendingRequests entries={pending} /> : null}

          <ActiveRoster entries={active} />
        </div>
      )}
    </>
  );
}
