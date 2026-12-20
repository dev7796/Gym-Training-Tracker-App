import type { Exercise, SessionLog, WorkoutSession } from "@/lib/types";

/**
 * Client-safe copy of the shape `listSessions` returns. The services layer is
 * server-only, so client components describe the data they receive here
 * instead of importing from `@/lib/services/*`.
 */
export interface SessionSummary extends WorkoutSession {
  logs: (SessionLog & { exercise: Pick<Exercise, "id" | "name" | "category"> | null })[];
}
