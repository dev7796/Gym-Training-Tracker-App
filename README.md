# FitCoach

A mobile-first web app for personal trainers and their clients.

A trainer signs clients up, records their body measurements every two weeks, builds workout plans (by hand or with AI), logs each set during a live session, and the app awards progress badges on its own. A trainee gets a read-only portal with their plan, graphs and badges.

It is built API-first and ships as a Progressive Web App, so it can later be wrapped into an iOS or Android app with Capacitor.

| Roster with due banner | Plan builder | Live session | Trainee portal |
|---|---|---|---|
| <img src="docs/screenshots/18-roster-due-banner.png" width="180" alt="Trainer roster with a check-ins due banner"> | <img src="docs/screenshots/09-plan-builder.png" width="180" alt="Workout plan builder"> | <img src="docs/screenshots/10-live-session.png" width="180" alt="Live session tracker"> | <img src="docs/screenshots/15-trainee-plan.png" width="180" alt="Trainee read-only plan"> |

More in `docs/screenshots`. These come from the end-to-end test run.

## Contents

- [What it does](#what-it-does)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Deploy to Vercel + Supabase](#deploy-to-vercel--supabase)
- [Go-live checklist](#go-live-checklist)
- [How security works](#how-security-works)
- [Project layout](#project-layout)
- [REST API](#rest-api)
- [Database](#database)
- [Badges](#badges)
- [Tests](#tests)
- [Wrapping as a native app](#wrapping-as-a-native-app)
- [Exercise data and pictures](#exercise-data-and-pictures)
- [Known limits](#known-limits)

## What it does

| Area | What you get |
|---|---|
| Sign-up | Public registration as **trainer** or **trainee**, CAPTCHA, email verification |
| Trainer linking | A trainee picks a trainer from a searchable directory, or types an invite code or username |
| Instant alerts | The trainer gets an in-app notification in real time and an email: "New trainee [Name] has signed up and requested to join your roster." |
| Roster | Approve / Onboard (pending -> active), decline or archive. "Measurements due" banner at 14 days |
| Baseline + metrics | Height, goals, injury and equipment notes. Weight, body fat %, chest, waist, hips, arms, thighs, each entry time-stamped, with Recharts graphs |
| 14-day reminder | A daily cron creates an in-app notification (and an optional email) when a trainee's last measurement is 14+ days old |
| AI plans | `POST /api/ai/generate-plan` asks Gemini for a day-wise plan in a strict JSON schema. The trainer reviews, edits and saves it as a draft |
| Plan builder | Seven muscle groups, a searchable exercise library (163 seeded, plus custom ones), days with sets, reps and rest |
| Share to Trainee | Plans are **Draft** (trainer only) until the trainer presses **Share to Trainee** |
| Live session | Phone-friendly logging of weight (kg or lb), reps and notes, with the **last** and **best** lift shown next to the inputs |
| Badges | Personal record, weight / body-fat milestone and consistency streak, awarded automatically, with a celebration pop-up |
| Trainee portal | Read-only: shared plans, progress graphs, session history, badges |
| Dark / light | Follows the system, with a toggle |

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript |
| UI | Tailwind CSS v4, shadcn/ui (Radix), Lucide icons, next-themes |
| Charts | Recharts |
| Data + auth | Supabase: PostgreSQL, Auth with email verification, Realtime, Row-Level Security |
| AI | Google Gemini (`gemini-2.5-flash`) through `@google/genai`, JSON-schema output |
| Email | Resend |
| Jobs | Vercel Cron (a `pg_cron` alternative is in `supabase/schema.sql`) |
| Abuse protection | Cloudflare Turnstile, Upstash Redis rate limiting |
| Validation | Zod on every server action and API route |
| Tests | Vitest + Testing Library (100% coverage gate), PGlite (real Postgres in memory), Playwright |

## Run it locally

You need Node.js 20 or newer and a free [Supabase](https://supabase.com) project.

**1. Install**

```bash
npm install
cp .env.example .env.local
```

**2. Create the database**

In the Supabase dashboard open **SQL Editor** and run these files, in this order:

1. `supabase/schema.sql` (tables, security policies, triggers)
2. `supabase/seed.sql` (the exercise library)
3. Optional: `supabase/seed_exercise_images.sql` (pictures; read [the note](#exercise-data-and-pictures) first)

Run `schema.sql` once, on a fresh project.

**3. Point Supabase emails at the app**

In **Authentication -> URL Configuration**:

- Site URL: `http://localhost:3000`
- Redirect URLs: add `http://localhost:3000/auth/confirm`

In **Authentication -> Emails**, change the link in two templates so it works on any device:

- *Confirm signup*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
- *Reset password*: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/update-password`

Keep **Confirm email** switched on (Authentication -> Sign In / Providers -> Email).

**4. Fill in `.env.local`**

At minimum set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` (Project Settings -> API), and `GEMINI_API_KEY` ([get one free](https://aistudio.google.com/apikey)). The CAPTCHA test keys already in the file work for local use. See [Environment variables](#environment-variables).

**5. Start**

```bash
npm run dev
```

Open <http://localhost:3000>. Sign up as a trainer, then (in a private window) as a trainee using the trainer's invite code from **Account**.

Supabase's built-in email sender allows only a few emails per hour. For real use, set up custom SMTP in Supabase (Resend works: Authentication -> Emails -> SMTP Settings).

## Environment variables

`.env.example` documents every variable. Summary:

| Variable | Needed | Where it runs | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | yes | browser + server | Public address of the site, used in email links |
| `NEXT_PUBLIC_APP_TIME_ZONE` | no | browser + server | The one time zone dates are shown in (IANA name, default `UTC`) |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | browser + server | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | browser + server | Public key. Safe to expose: RLS protects the data |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | **server only** | Bypasses RLS. Used for two things only: trainer email lookup and the cron job |
| `GEMINI_API_KEY` | for AI | **server only** | Google Gemini key |
| `GEMINI_MODEL` | no | server | Defaults to `gemini-2.5-flash` |
| `GEMINI_BASE_URL` | no | server | Route Gemini calls through a gateway. Unset = call Google directly |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | yes | browser | Turnstile widget key |
| `TURNSTILE_SECRET_KEY` | yes | **server only** | Turnstile verification key. Without it sign-up is refused |
| `CAPTCHA_MODE` | no | server | `app` (default) or `supabase`. See the go-live checklist |
| `RESEND_API_KEY` | for email | **server only** | Without it emails are skipped; in-app alerts still work |
| `EMAIL_FROM` | for email | server | A sender on a domain verified in Resend |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | production | **server only** | Shared rate limits across server instances |
| `CRON_SECRET` | production | **server only** | Lets only Vercel Cron call the reminder job |
| `ALLOWED_ORIGINS` | no | server | Extra origins allowed to call `/api` (a Capacitor shell) |

A variable that starts with `NEXT_PUBLIC_` is sent to the browser. Never put a secret in one.

## Deploy to Vercel + Supabase

**Supabase**

1. Create a project. Run `supabase/schema.sql`, then `supabase/seed.sql`, in the SQL Editor.
2. Authentication -> URL Configuration: set **Site URL** to `https://your-domain.com` and add `https://your-domain.com/auth/confirm` to **Redirect URLs**.
3. Authentication -> Emails: update the two templates as in [Run it locally](#run-it-locally), and set up custom SMTP.
4. Database -> Replication: confirm `notifications` is in the `supabase_realtime` publication (the schema adds it).

**Vercel**

1. Push this folder to a Git repository and import it in Vercel (framework: Next.js, no extra settings).
2. Project -> Settings -> Environment Variables: add every variable from `.env.example` with production values. Set `NEXT_PUBLIC_APP_URL` to your real `https://` address.
3. Deploy. `vercel.json` already schedules the reminder job daily at 13:00 UTC. Vercel sends `CRON_SECRET` to it automatically once that variable is set.
4. Open the site and run through sign-up once.

Prefer the job inside Postgres? Enable `pg_cron` in Supabase and run the snippet at the end of section 6 in `supabase/schema.sql`. That creates the in-app reminders without Vercel Cron (no emails).

## Go-live checklist

Do these before you tell the public about the site.

- [ ] **Real Turnstile keys.** The test keys in `.env.example` always pass. Create a widget at Cloudflare and set both keys.
- [ ] **Turn on CAPTCHA inside Supabase too.** The anon key is public, so a bot can call Supabase Auth directly and skip this app's CAPTCHA. In Supabase: Authentication -> Attack Protection -> enable CAPTCHA with your Turnstile secret, then set `CAPTCHA_MODE=supabase` here so the token is passed through.
- [ ] **Upstash Redis** variables set. Without them the rate limiter counts per server instance, which is not a real limit on Vercel.
- [ ] **`CRON_SECRET`** set to a long random value (`openssl rand -base64 32`).
- [ ] **Custom SMTP** in Supabase and a verified sender domain in Resend.
- [ ] **Email confirmation** still on in Supabase.
- [ ] Supabase -> Project Settings -> Database: **enforce SSL**, and add **network restrictions** if you never connect to Postgres directly.
- [ ] Supabase Auth: raise the minimum password length to 8 and consider leaked-password protection.
- [ ] Replace the placeholder icons in `public/icons` and set your own app name in `src/lib/env.ts` and `src/app/manifest.ts`.
- [ ] Add a privacy policy and terms page. The app stores health-related data (weight, body fat, injury notes).
- [ ] Decide on [exercise pictures](#exercise-data-and-pictures).
- [ ] Run `npm run build && npm test` on the commit you ship.

## How security works

Access is checked in four places. Each one alone would be enough to stop a wrong request; together a mistake in one is caught by the next.

```
browser -> middleware -> server action / API route -> service -> database (RLS)
            signed in?     Zod + role + rate limit     owns it?    owns it? (again)
```

1. **Middleware** (`src/middleware.ts`): HTTPS only, a strict Content-Security-Policy with a fresh nonce per request, session refresh, and sign-in required for `/trainer` and `/trainee`.
2. **Action / route wrapper** (`src/lib/action.ts`, `src/lib/http.ts`): the caller comes from the verified session, never from the request body. Input is parsed with Zod. Trainer-only operations check `role === 'trainer'`. Writes are rate limited per user. API routes also check the `Origin` header (CORS and CSRF).
3. **Service** (`src/lib/services/*`): before touching a trainee's data, `assertActiveTrainerOf()` looks up the link in the database. An id typed into a URL proves nothing.
4. **Row-Level Security** (`supabase/schema.sql`, section 7): the database repeats the rules. A trainer reaches only trainees with an **active** link to them. A trainee can only `SELECT` their own rows and has **no** insert, update or delete policy on workouts, logs, measurements or badges.

Other points:

- **Secrets stay on the server.** `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are read only in `src/lib/env.server.ts`, which imports `server-only`: the build fails if client code ever imports it.
- **Session cookies are HTTP-only, Secure and SameSite=Lax.** Page JavaScript cannot read them. The browser gets a short-lived access token for Realtime from `/api/v1/realtime-token`.
- **Notifications and badges cannot be forged.** Only database triggers and the service role can create them.
- **Sign-up data is untrusted.** The `handle_new_user()` trigger validates every field. Any role other than `trainer` becomes `trainee`. A user can never change their own role.
- **CAPTCHA fails closed.** With no `TURNSTILE_SECRET_KEY`, sign-up and the AI endpoint refuse every request.
- **The AI is boxed in.** Exercise names are pinned to the library by the JSON schema, the answer is re-validated with Zod, trainee notes are marked as data and stripped of angle brackets, and nothing is saved until the trainer approves it. Only height, weight, body fat, goals and notes are sent to Google; no name or email.
- **Rate limits** (`src/lib/rate-limit.ts`): auth 10 per 10 minutes per IP, directory search 60 per minute per IP, AI 5 per minute and 40 per day per trainer, other writes 120 per minute per user.

## Project layout

```
supabase/
  schema.sql                 tables, RLS policies, triggers, badge logic, RPC functions
  seed.sql                   163 exercises across 7 muscle groups
  seed_exercise_images.sql   optional pictures (rights unverified)
src/
  middleware.ts              HTTPS, CSP nonce, session refresh, sign-in gate
  app/
    page.tsx                 landing page
    (auth)/                  login, signup, verify-email, forgot-password, update-password
    auth/confirm/route.ts    email link handler
    dashboard/               redirects to /trainer or /trainee
    trainer/                 roster, trainees/[id], plans builder, AI, exercises, sessions, alerts, account
    trainee/                 my plan, progress, badges, alerts, account (read-only)
    api/ai/generate-plan     Gemini plan generator
    api/cron/…               14-day reminder job
    api/v1/…                 REST API (same services as the UI)
    manifest.ts              PWA manifest
  actions/                   server actions: auth, roster, measurements, exercises, plans, sessions, account
  lib/
    services/                business logic (the only code that queries the database)
    ai/                      prompt, JSON schema, Gemini call
    supabase/                server, admin and cookie helpers
    validation.ts            every Zod schema
    auth.ts  action.ts  http.ts  rate-limit.ts  captcha.ts  email.ts  errors.ts
    types.ts  units.ts  format.ts  env.ts  env.server.ts
  components/
    ui/                      shadcn/ui
    trainer/ builder/ session/ trainee/   screens
    …                        shared: app shell, charts, badge celebration, notifications
  hooks/                     useAction, useRealtimeNotifications
public/sw.js                 service worker (installable; never caches private data)
public/offline.html          the page shown with no connection (one plain file)
tests/                       unit, database security, end-to-end
docs/UI_BRIEF.md             conventions for building new screens
```

**Where to change things**

| I want to… | Edit |
|---|---|
| Change colors or radius | `src/app/globals.css` (`:root` and `.dark`) |
| Add a page to the menu | `NAV_ITEMS` in `src/components/app-nav.tsx` |
| Change who can see or edit something | the policy in `supabase/schema.sql` **and** the service in `src/lib/services` |
| Change badge rules | section 5 of `supabase/schema.sql` |
| Change a rate limit | `LIMITS` in `src/lib/rate-limit.ts` |
| Change the AI prompt | `src/lib/ai/plan-utils.ts` |
| Add or rename exercises | `scripts/build_exercise_seed.py`, then re-run it |

## REST API

Everything the UI does is also available under `/api/v1`, backed by the same service functions. Send the session cookie (web) or `Authorization: Bearer <Supabase access token>` (native app).

Success is `{ "data": ... }`. Failure is `{ "error": { "message": "...", "fieldErrors": { ... } } }` with a matching HTTP status.

| Method and path | Who | Does |
|---|---|---|
| `GET /api/v1/me` | any | Profile, unread count, trainee's trainer link |
| `GET /api/v1/trainers?q=` or `?code=` | public | Trainer directory search / invite-code lookup |
| `POST /api/v1/trainers` | trainee | Request a trainer |
| `GET /api/v1/roster` | trainer | Pending and active trainees |
| `PATCH /api/v1/roster/:linkId` | trainer | Approve, decline or archive |
| `GET, PATCH /api/v1/trainees/:id` | trainer | Profile and baseline details |
| `GET, POST /api/v1/trainees/:id/measurements` | read: both, write: trainer | Bi-weekly metrics |
| `DELETE /api/v1/measurements/:id` | trainer | Remove an entry |
| `GET /api/v1/trainees/:id/badges` | both | Earned badges |
| `GET, POST /api/v1/trainees/:id/plans` | read: both, write: trainer | Plans (a trainee gets published ones only) |
| `GET, PATCH, DELETE /api/v1/plans/:id` | read: both, write: trainer | One plan with days and exercises |
| `POST, DELETE /api/v1/plans/:id/publish` | trainer | Share to Trainee / unshare |
| `POST /api/v1/plans/:id/days` | trainer | Add a day |
| `PATCH, DELETE /api/v1/days/:id` | trainer | Edit or remove a day |
| `POST /api/v1/days/:id/exercises` | trainer | Add an exercise to a day |
| `PATCH, DELETE /api/v1/workout-exercises/:id` | trainer | Sets, reps, rest, order |
| `GET, POST /api/v1/trainees/:id/sessions` | read: both, start: trainer | Session history / start a live session |
| `GET, POST, PATCH /api/v1/sessions/:id` | trainer | Tracker view / log a set / complete |
| `DELETE /api/v1/session-logs/:id` | trainer | Remove a set |
| `GET, POST /api/v1/exercises` | read: both, write: trainer | Library / add custom |
| `PATCH, DELETE /api/v1/exercises/:id` | trainer | Own custom exercises only |
| `GET, PATCH /api/v1/notifications` | any | List / mark all read |
| `PATCH, DELETE /api/v1/notifications/:id` | any | Mark read / dismiss |
| `GET /api/v1/realtime-token` | any | Short-lived token for Realtime |
| `POST /api/ai/generate-plan` | trainer | Draft plan from Gemini (needs a CAPTCHA token) |
| `GET /api/cron/measurement-reminders` | cron secret | Daily reminder job |

## Database

Tables (all with RLS on): `profiles`, `trainer_trainee_links`, `trainee_details`, `measurements`, `exercises`, `workout_plans`, `workout_days`, `workout_exercises`, `workout_sessions`, `session_logs`, `badges`, `notifications`.

Two tables go beyond the original list, for a reason:

- `trainee_details` holds the baseline that does not change every two weeks (height, goals, injuries, equipment).
- `workout_sessions` is the header for one live session; `session_logs` holds its sets. Streaks need to know which sessions were completed.

Everything is stored in metric (kg, cm). The app converts to and from pounds and inches based on each user's **Units** setting.

## Badges

Badges are awarded by database triggers, so they cannot be missed or faked.

| Badge | Rule |
|---|---|
| Personal record | A set heavier than the best from every earlier session of that exercise. The first log sets the baseline. One per exercise per session |
| Weight milestone | One badge for every 2 kg (about 5 lb) lost since the first weigh-in |
| Body recomp | One badge for every 1 point of body fat dropped since the first check-in |
| Consistency streak | 3, 5, 10, 20, 30, 50 and 100 completed sessions in a row with no gap longer than 7 days |

The trainer sees a celebration pop-up when their action unlocks a badge. The trainee sees it live through Realtime.

## Tests

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test                # 1,052 tests: 580 server, 422 screen, 50 database security
npm run test:coverage   # same tests, fails below 100% coverage
npm run build           # production build
```

**Coverage is 100%** for lines, branches, functions and statements across `src/` (162 files). The gate lives in `vitest.config.mts`, so a new untested line fails the run. Only `src/components/ui` (vendored shadcn/ui) is left out. Five `/* v8 ignore */` comments mark type-narrowing guards the UI cannot reach; each one states why.

The tests were checked by breaking the code on purpose: 18 single-line faults (CAPTCHA fails open, cron secret skipped, ownership check removed, open redirect, wrong unit constant and more). 17 were caught at once. One slipped through, so that test was tightened; all 18 are now caught.

**Unit tests** (`tests/unit`, `tests/ui`) cover every service, server action, API route, the middleware, hooks, components and pages. See `docs/TESTING.md` for how they are written.

**Code review.** The code was reviewed with AutoSDE (Amazon's automated reviewer). Over three passes it raised eight issues, none blocking. Six were fixed. Two were declined: one was a false alarm about an import, and one asked for a manual channel retry that the Realtime client already does itself.

**Database security tests** (`tests/db`) load the real `supabase/schema.sql` into PGlite (Postgres compiled to WebAssembly) and check every rule in both directions: the allowed person succeeds, everyone else is refused. They were also proven to fail when a policy is removed.

**End-to-end tests** (`tests/e2e`) drive the real app in Chrome against real Postgres and real PostgREST (the REST layer Supabase runs), with no Docker. They need [uv](https://docs.astral.sh/uv/). In separate terminals:

```bash
npm run test:e2e:stack      # Postgres + PostgREST + test doubles, on 127.0.0.1
npm run test:e2e:app        # builds the app against that stack, serves it on 127.0.0.1:3111
npm run test:e2e            # 63 checks: the main journey
npm run test:e2e:extended   # 76 checks: everything else (restart the app first; it trips the rate limits)
```

Screenshots land in `.local-stack/shots`.

| Suite | Covers |
|---|---|
| `smoke.py` | Sign-up, invite code, approve, baseline, measurements and weight badge, plan, Share to Trainee, live session, PR and streak badges, trainee portal, who-can-see-what, 14-day cron |
| `smoke_extended.py` | Email verification link, password reset, live notifications, trainer directory picker, decline / cancel / archive, plan builder and AI review driven through the UI, AI error messages, custom exercises, kg/lb switch, Bearer-token API and CORS, PWA manifest, service worker and offline page, emails, rate limits |

**What is real and what is a stand-in in those tests**

| Piece | In the tests | Meaning |
|---|---|---|
| PostgreSQL, schema, RLS, triggers | Real | Proven |
| PostgREST queries | Real | Proven |
| The app (Next.js production build) | Real | Proven |
| Cloudflare Turnstile | Real service, test keys | The wiring is proven |
| Supabase Auth | Stand-in | The app's side is proven: sign-up, verify link, log-in, reset, cookies |
| Supabase Realtime | Stand-in | The app's side is proven: subscribe, toast, unread count, live celebration |
| Gemini | Stand-in | The request (key, system rules, JSON schema, no personal data) and every response path are proven |
| Resend | Stand-in | The emails the app sends (recipient, subject, text) are proven |

So four things can only be confirmed on your own accounts. Do this once after the first deploy:

1. **Supabase email:** sign up with a real address and open the verification link on another device.
2. **Supabase Realtime:** keep the trainer's roster open, sign a trainee up in another browser, and watch for the toast within a second or two.
3. **Gemini:** press **Generate AI Plan** for a trainee with goals filled in. This is the only check of how good the plan is and whether Google accepts the schema.
4. **Resend:** confirm the "New trainee request" email arrives (needs a verified sender domain).

## Wrapping as a native app

The app is ready for [Capacitor](https://capacitorjs.com):

- All business logic sits behind `/api/v1` and server actions; no screen queries the database directly.
- `/api/v1` accepts `Authorization: Bearer <access token>`, so a native shell can sign in with the Supabase SDK and call the same endpoints.
- Set `ALLOWED_ORIGINS=capacitor://localhost,http://localhost` so the shell's origin passes the CORS check.
- The manifest, icons, safe-area padding and the bottom tab bar are in place.

Simplest path: point Capacitor's `server.url` at the deployed site. For an offline-capable shell, build native screens against `/api/v1`.

## Exercise data and pictures

- **Exercise data** (names, muscles, form cues) comes from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), released into the public domain under The Unlicense. `scripts/build_exercise_seed.py` builds `supabase/seed.sql` from it.
- **Pictures are opt-in.** `supabase/seed_exercise_images.sql` links to that project's images, but its owner says their copyright is **not verified** and to review it before commercial or public use. Without pictures each exercise shows a tinted tile with its muscle-group icon.
- Copying photos from Google Images or from other fitness sites would infringe copyright, so the app does not do that. For a public launch use pictures you own or license. [wger](https://wger.de) publishes exercise images under Creative Commons licences (check each image's licence and credit the author). A trainer can also paste an `https://` picture link on any custom exercise.

## Known limits

- One trainer per trainee.
- Workout plans from the AI are drafts for a qualified trainer to review. They are not medical advice.
- Dates are shown in one app-wide time zone (`NEXT_PUBLIC_APP_TIME_ZONE`), not each visitor's own.
- The in-memory rate limiter is for local development only. Use Upstash in production.
- Saving a whole generated plan uses several inserts. If one fails the plan is removed again, but it is not a single database transaction.
- The service worker makes the app installable and shows an offline page. It does not cache data for offline use, on purpose: pages hold private data.
- Deleting an account is done from the Supabase dashboard (Authentication -> Users). All of that user's rows are removed with it.
