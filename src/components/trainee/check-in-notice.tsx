import { CalendarClock } from "lucide-react";

/** Banner shown when the trainee's bi-weekly check-in is overdue. No write action. */
export function CheckInNotice() {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-warning/15 p-4 text-sm">
      <CalendarClock className="mt-0.5 size-5 shrink-0 text-warning-text" aria-hidden />
      <p className="text-foreground">
        Your bi-weekly check-in is due. Ask your trainer to record your measurements.
      </p>
    </div>
  );
}
