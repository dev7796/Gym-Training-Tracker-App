# FitCoach UI brief

Read this whole file before writing any page. It is the contract between the
backend (already built and tested) and the screens.

## 1. Stack

- Next.js 15 App Router, React 19, TypeScript strict. No `any`.
- Tailwind CSS v4 (tokens in `src/app/globals.css`). No `tailwind.config`.
- shadcn/ui, **Radix** flavour (`asChild` works). Components are already in
  `src/components/ui`: alert, alert-dialog, avatar, badge, button, card, checkbox,
  dialog, dropdown-menu, input, label, progress, scroll-area, select, separator,
  sheet, skeleton, sonner, switch, table, tabs, textarea, tooltip.
  Read a component's file before using it; do not guess props.
  Button variants: default, outline, secondary, ghost, destructive, link.
  Button sizes: default, xs, sm, lg, icon, icon-xs, icon-sm, icon-lg.
- Icons: `lucide-react` only. `cn()` comes from `@/lib/utils`.
- Charts: `recharts` (see `src/components/measurement-charts.tsx` for the house style).
- Toasts: `import { toast } from "sonner"`.
- Do NOT add npm packages. Do NOT run `next build` or `next dev` (other
  people are working in this folder at the same time and `.next` would clash).

## 2. Hard rules (security)

1. **Reads** happen in Server Components through `src/lib/services/*`, after
   `const actor = await requirePageRole("trainer" | "trainee")` from `@/lib/auth`.
2. **Writes** happen only through the server actions in `src/actions/*`.
   Never write to the database any other way.
3. Client Components (`"use client"`) must NEVER import from `@/lib/services/*`,
   `@/lib/auth`, `@/lib/env.server`, `@/lib/supabase/*`, `@/lib/action`,
   `@/lib/http`, `@/lib/captcha`, `@/lib/email` or `@/lib/rate-limit`. Those are
   server-only and the build fails if you do. Pass data down as props.
   Client-safe imports: `@/lib/types`, `@/lib/units`, `@/lib/format`,
   `@/lib/badge-meta`, `@/lib/utils`, `@/lib/env` (public values),
   `@/lib/ai/plan-utils` (types and pure helpers), `@/actions/*`.
4. Never create a Supabase client in the browser. Never read or write cookies.
5. Never render user text with `dangerouslySetInnerHTML`.
6. The trainee area is **read-only**. No trainee page may call a trainer
   action. The only trainee writes are: `requestTrainerAction`,
   `cancelTrainerRequestAction`, and the account/notification actions.
7. Do NOT edit anything under `src/lib`, `src/actions`, `src/components/ui`,
   `supabase/`, `src/middleware.ts`, or the shared components listed in
   section 5. If something is missing, work without it and say so in your
   final report. New components go in your own folder (section 8).

## 3. Data: services you can call from Server Components

Every function takes `actor` first. All throw `AppError` on failure; a page
may let that bubble to `src/app/error.tsx`, or call `notFound()` from
`next/navigation` when `error.status` is 403/404.

`@/lib/services/roster`
- `listRoster(actor): RosterEntry[]` trainer. Pending + active trainees, each with
  `link`, `trainee {id, full_name, username, avatar_url, unit_system}`,
  `last_measured_at`, `days_since_measurement`, `measurement_due` (true at 14+ days).
- `getTraineeForTrainer(actor, traineeId): { link, trainee: Profile, details: TraineeDetails | null }`
  trainer; throws 403 unless the trainee is on their ACTIVE roster.
- `getTraineeDetails(actor, traineeId): TraineeDetails | null`
- `getMyTrainer(actor): { link, trainer } | null` trainee. `link.status` is
  pending / active / declined / archived.

`@/lib/services/measurements`
- `listMeasurements(actor, traineeId): Measurement[]` oldest first.

`@/lib/services/badges`
- `listBadges(actor, traineeId): Badge[]` newest first.

`@/lib/services/exercises`
- `listExercises(actor, { category?, q? }): Exercise[]` global + the trainer's own
  (`is_global === false && created_by === actor.userId` means "custom, editable").

`@/lib/services/plans`
- `listPlans(actor, traineeId): WorkoutPlan[]` headers only.
- `listPlansFull(actor, traineeId): WorkoutPlanFull[]` with days and exercises.
- `listPublishedPlans(actor, traineeId): WorkoutPlanFull[]` trainee dashboard.
- `getPlan(actor, planId): WorkoutPlanFull` days sorted by `day_number`,
  exercises by `position`, each with `.exercise: Exercise`.

`@/lib/services/sessions`
- `getSessionView(actor, sessionId): SessionView` trainer. `{ session, trainee,
  day | null, logs, exercises: Record<id, Exercise>, history: Record<exerciseId,
  ExerciseHistory> }`. `history` is from BEFORE this session: show
  `last_weight_kg × last_reps` and `best_weight_kg` next to each exercise.
- `listSessions(actor, traineeId, limit?): SessionSummary[]` past sessions with
  `logs[]` (each log has `.exercise {id, name, category}`).
- `getExerciseHistory(actor, traineeId, exerciseIds): Record<id, ExerciseHistory>`

`@/lib/services/notifications` is already used by the shell; you rarely need it.

All row types are in `@/lib/types`. Read that file.

## 4. Writes: server actions

Every action takes ONE plain object and returns
`ActionResult<T> = { ok: true, data: T } | { ok: false, error: string, fieldErrors?: Record<string, string[]> }`.
They never throw. Call them from Client Components with the `useAction` hook:

```tsx
"use client";
import { useAction } from "@/hooks/use-action";
import { addMeasurementAction } from "@/actions/measurements";

const save = useAction(addMeasurementAction, { success: "Measurement saved" });
// save.run(input) -> Promise<ActionResult>; save.pending; save.fieldErrors.weight?.[0]
// An error toast is shown for you. After success the page data refreshes
// by itself (actions call revalidatePath). Call router.refresh() only if needed.
```

`@/actions/roster`
- `respondToLinkAction({ linkId, decision: "active" | "declined" | "archived" })`
- `saveTraineeDetailsAction({ traineeId, unitSystem, height?, targetWeight?, fitnessGoals?, injuryNotes?, equipmentNotes? })`
- `requestTrainerAction({ trainerId? , code? })` trainee
- `cancelTrainerRequestAction()` trainee

`@/actions/measurements`
- `addMeasurementAction({ traineeId, unitSystem, measuredAt?, weight?, bodyFatPct?, chest?, waist?, hips?, arms?, thighs?, notes? })`
  -> `{ measurement, newBadges: Badge[] }`
- `deleteMeasurementAction({ measurementId })`

`@/actions/exercises`
- `createExerciseAction({ name, category, targetMuscles: string[], equipment?, formCues: string[], imageUrl? })`
- `updateExerciseAction({ id, ...same fields })`
- `deleteExerciseAction({ id })`

`@/actions/plans`
- `createPlanAction({ traineeId, title, notes? })` -> `WorkoutPlan`
- `updatePlanAction({ planId, title, notes? })`
- `deletePlanAction({ planId })`
- `publishPlanAction({ planId })` this is "Share to Trainee"
- `unpublishPlanAction({ planId })`
- `addDayAction({ planId, dayNumber, title, weekday?, focus?, notes? })`
- `updateDayAction({ dayId, title, weekday?, focus?, notes? })`
- `deleteDayAction({ dayId })`
- `addWorkoutExerciseAction({ dayId, exerciseId, targetSets?, targetReps?, restSeconds?, notes? })`
- `updateWorkoutExerciseAction({ id, targetSets, targetReps, restSeconds, notes?, position? })`
- `removeWorkoutExerciseAction({ id })`
- `saveGeneratedPlanAction({ traineeId, title, notes?, source?: "ai" | "manual", days: [{ dayNumber, title, focus?, exercises: [{ exerciseId, targetSets, targetReps, restSeconds, notes? }] }] })`
  -> `WorkoutPlan` (always saved as a draft)

`@/actions/sessions`
- `startSessionAction({ traineeId, dayId? })` -> `WorkoutSession`
- `logSetAction({ sessionId, exerciseId, workoutExerciseId?, setNumber, weight, unit: "kg" | "lb", reps, notes? })`
  -> `{ log, newBadges }`
- `deleteLogAction({ logId })`
- `completeSessionAction({ sessionId, notes? })` -> `{ session, newBadges }`

`@/actions/account`: `markNotificationsReadAction`, `deleteNotificationAction`, `updateProfileAction`.

### Units (important)

The database is metric (kg, cm). Forms send numbers **in the user's unit**
plus `unitSystem` (or `unit` for a logged set); the server converts. To
display, use `formatWeight(kg, unitSystem)`, `formatLength(cm, unitSystem)`,
`fromKg`, `fromCm`, `weightUnit`, `lengthUnit` from `@/lib/units`.
Use the **viewer's** `actor.profile.unit_system`.

### Badges

When an action returns `newBadges`, celebrate them:

```tsx
import { useCelebrate } from "@/components/badge-celebration";
const celebrate = useCelebrate();
const result = await save.run(values);
if (result.ok) celebrate(result.data.newBadges);
```

### AI plan generation (the one REST call from the UI)

```ts
const response = await fetch("/api/ai/generate-plan", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ traineeId, daysPerWeek, sessionMinutes, experience, focus, captchaToken }),
});
const body = await response.json(); // { data: GeneratedPlan } or { error: { message } }
```

`GeneratedPlan` is exported from `@/lib/ai/plan-utils`:
`{ title, summary, days: [{ dayNumber, title, focus, exercises: [{ exerciseId, exerciseName, category, targetSets, targetReps, restSeconds, notes }] }], skipped: string[] }`.
The endpoint needs a CAPTCHA token: render `<Captcha key={attempt} onToken={setToken} />`
from `@/components/captcha` in the dialog, and bump `attempt` after every
request (a token works once). It can take 10-30 seconds: show a clear
loading state. Show `skipped` names as a small note. Nothing is saved until
the trainer presses save, which calls `saveGeneratedPlanAction`.

## 5. Shared components (reuse, do not copy, do not edit)

- `PageHeader` `{ title, description?, back?: { href, label }, children? (actions) }` from `@/components/page-header`
- `EmptyState` `{ icon, title, description?, children? }` from `@/components/empty-state`
- `ExerciseImage` `{ exercise, className? }` and `CATEGORY_STYLE` from `@/components/exercise-image`
- `BadgeCard` `{ badge }`, `BadgeGrid` `{ badges }` from `@/components/badge-card`
- `MeasurementCharts` `{ measurements (oldest first), unitSystem }` from `@/components/measurement-charts`
- `TrainerPicker` `{ value: PickedTrainer | null, onChange }` from `@/components/trainer-picker`
- `Captcha` `{ onToken }` from `@/components/captcha`
- `useCelebrate()` from `@/components/badge-celebration`
- `useAction(action, { success?, onSuccess? })` from `@/hooks/use-action`
- `initials(name)` from `@/lib/format`
- `formatDate`, `formatDateTime`, `timeAgo`, `formatRest` from `@/lib/format`
- `CATEGORY_LABELS`, `MUSCLE_CATEGORIES`, `MEASUREMENT_INTERVAL_DAYS` from `@/lib/types`
- `badgeMeta(type)` from `@/lib/badge-meta`

The signed-in frame (top bar, bottom tab bar on phones, max width, page
padding) already exists in `src/components/app-shell.tsx` via
`src/app/trainer/layout.tsx` and `src/app/trainee/layout.tsx`. A page returns
only its own content, starting with `<PageHeader />`.

## 6. Look and feel

Clean, gym-friendly, **mobile-first**. A trainer uses this one-handed on a
phone between sets.

- Design for a 375 px wide screen first, then add `sm:` / `md:` / `lg:`.
- Use theme tokens only, so light and dark both work: `bg-background`,
  `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`,
  `border`, `bg-primary text-primary-foreground`, `text-primary`,
  `text-destructive`, `bg-primary/10`, `bg-warning text-warning-foreground` (solid
  chip) or `bg-warning/15 text-warning-text` (tinted banner).
  No hex colors, no `bg-white`, no `text-black`, no `dark:` overrides of
  your own (the tinted classes in `exercise-image.tsx` and `badge-meta.ts`
  are the only exception; reuse those).
- Cards: shadcn `Card`, or `rounded-xl border bg-card p-4`. Lists: `space-y-2` / `space-y-3`.
- Section title: `text-lg font-semibold`. Help text: `text-sm text-muted-foreground`.
- Touch targets at least 44 px tall on phones (`size="lg"` buttons, `min-h-11` rows).
- Number inputs: `type="number" inputMode="decimal"` with `step`, and a unit label.
- Every list has an `EmptyState`. Every async button shows a pending label and is disabled.
- Destructive actions (delete plan, remove exercise, archive trainee) ask
  first with `AlertDialog`.
- Forms: `Label` + `Input` + a `text-xs text-destructive` line for
  `fieldErrors`. Use `id`/`htmlFor`. Disable submit while pending.
- Add a `loading.tsx` with `Skeleton` blocks for each route you own.
- Accessibility: real `<button>`/`<a>`, `aria-label` on icon-only buttons,
  headings in order, visible focus.
- Status chips: shadcn `Badge` (`variant="secondary"` for neutral,
  `variant="outline"` for draft, default for published/active).
- Plain, short interface text. No lorem ipsum, no placeholder data.

## 7. Next.js 15 notes

- `params` and `searchParams` are Promises: `const { traineeId } = await params;`
- A page is a Server Component by default. Put interactivity in small
  `"use client"` files next to the page.
- Validate id params with `idSchema.safeParse(id)` from `@/lib/validation`
  and call `notFound()` when invalid.
- Export `metadata` (`{ title: "..." }`) from every page.

## 8. Before you finish

Run these from the project root and fix everything in YOUR files:

```
npx tsc --noEmit
npx eslint <the folders you own>
```

Then report: the files you created, anything you could not do, and any
backend gap you hit.
