/**
 * Date helpers shared by server and client components.
 *
 * Every date is shown in ONE time zone, set with NEXT_PUBLIC_APP_TIME_ZONE
 * (an IANA name such as "America/New_York"; default "UTC"). Using a fixed
 * zone means the server and the browser always print the same text, and a
 * check-in dated Dec 20 reads Dec 20 for everyone.
 */

function resolveTimeZone(): string {
  const wanted = process.env.NEXT_PUBLIC_APP_TIME_ZONE || "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: wanted });
    return wanted;
  } catch {
    return "UTC"; // unknown zone name: fall back instead of crashing every page
  }
}

export const APP_TIME_ZONE = resolveTimeZone();

const DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: APP_TIME_ZONE });
const SHORT_DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: APP_TIME_ZONE });
const DATE_TIME = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: APP_TIME_ZONE,
});
const ISO_DAY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: APP_TIME_ZONE });

/** Today as "2026-12-20" in the app time zone. The value for a date input. */
export function todayIsoDate(now: Date = new Date()): string {
  return ISO_DAY.format(now);
}

/**
 * A day picked in a date input ("2026-12-20") -> the timestamp to store.
 * Noon UTC keeps the same calendar day in every time zone from UTC-11 to UTC+11.
 */
export function dateInputToIso(day: string): string {
  return `${day}T12:00:00.000Z`;
}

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

/** "Ana Trainee" -> "AT". For avatar circles. Works on the server and in the browser. */
export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}
