/** Small date helpers shared by server and client components. */

const DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });
const SHORT_DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const DATE_TIME = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "Dec 20, 2026" */
export function formatDate(iso: string | Date): string {
  return DATE.format(typeof iso === "string" ? new Date(iso) : iso);
}

/** "Dec 20" — for chart axes. */
export function formatShortDate(iso: string | Date): string {
  return SHORT_DATE.format(typeof iso === "string" ? new Date(iso) : iso);
}

/** "Dec 20, 3:15 PM" */
export function formatDateTime(iso: string | Date): string {
  return DATE_TIME.format(typeof iso === "string" ? new Date(iso) : iso);
}

/** "just now", "5 min ago", "3 h ago", "2 d ago", then a date. */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} d ago`;
  return formatDate(iso);
}

/** "90 sec" -> "1:30" style rest label. */
export function formatRest(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}
