# Testing guide

How tests are written in this project. Read it before adding a test.

## The bar

`npm run test:coverage` must report **100% lines, branches, functions and
statements** for everything under `src/`, except `src/components/ui/**`
(vendored shadcn/ui code). The thresholds live in `vitest.config.mts`.

A covered line is not the goal. A **caught bug** is. Every test must be able
to fail when the code it covers is broken:

- Assert on behavior: the value returned, the text on screen, the query that
  was sent, the action that was called and with what.
- No test without an `expect`. No "renders without crashing" as the only
  check. No snapshot-only tests.
- Test the refusal as well as the success: wrong role, not the owner, bad
  input, database error.

## Layout

```
tests/
  setup.ts                 DOM matchers + jsdom shims (auto-loaded)
  helpers/supabase.ts      fake Supabase client (createSupabaseMock)
  helpers/fixtures.ts      makeActor, makeProfile, makePlan, IDS, ...
  stubs/server-only.ts     stand-in for the "server-only" package
  unit/                    server code, Node environment
    lib/  services/  actions/  api/
  ui/                      React components and pages, jsdom environment
  db/                      real schema in PGlite (security rules)
  e2e/                     browser tests against the local stack
```

## Server code (Node)

Use the fake Supabase client. Queue what each query on a table returns, in
order, then assert on the result and on the recorded queries.
`tests/unit/services/measurements.test.ts` is the reference example.

```ts
const actor = makeActor();                         // a trainer; makeActor({ role: "trainee" }) for a trainee
actor.db.queue("trainer_trainee_links", { data: makeLink() });
actor.db.queue("measurements", { error: { code: "42501" } });
actor.db.queueRpc("exercise_history", { data: [] });

await expect(addMeasurement(actor, input)).rejects.toMatchObject({ status: 403 });
expect(actor.db.opsFor("measurements")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
expect(actor.db.countFor("badges")).toBe(0);
```

Mock framework and network modules with `vi.mock` at the top of the file,
then import the code under test with `await import(...)` (or rely on
vitest's hoisting):

```ts
const headers = new Headers({ "x-forwarded-for": "203.0.113.7" });
vi.mock("next/headers", () => ({ headers: async () => headers, cookies: async () => ({ getAll: () => [], set: vi.fn() }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((to: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to};307;` }); }), notFound: vi.fn(() => { throw Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }); }) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => task() }));
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("@/lib/auth")>()), requireActor: vi.fn(), getActorFromRequest: vi.fn() }));
```

- Environment variables: set them with `vi.stubEnv("NAME", "value")` and
  undo with `vi.unstubAllEnvs()`. `src/lib/env.ts` reads `process.env` at
  import time, so call `vi.resetModules()` and re-import when a test needs a
  different public value.
- `fetch`: `vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true }))))`.
- Time: `vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-20T12:00:00Z"))`.
- Silence expected `console.error` noise with `vi.spyOn(console, "error").mockImplementation(() => {})`
  and assert it was called when the log is part of the behavior.
- API routes: call the exported handler directly:
  `const response = await GET(new Request("http://app.test/api/v1/me"), { params: Promise.resolve({}) })`
  then check `response.status` and `await response.json()`.
- Server actions: mock `@/lib/auth` (`requireActor`) and the service module,
  call the action, check the `ActionResult` and that the service got the
  parsed input.

## Components and pages (jsdom)

Start the file with `// @vitest-environment jsdom`.
`tests/ui/components/account-form.test.tsx` is the reference example.

```tsx
// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const logSetAction = vi.fn();
vi.mock("@/actions/sessions", () => ({ logSetAction: (input: unknown) => logSetAction(input) }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/trainer", notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const { QuickLogRow } = await import("@/components/session/quick-log-row");
```

- Find elements the way a user does: `getByRole`, `getByLabelText`,
  `getByText`. Avoid test ids and CSS selectors.
- Drive with `userEvent`, wait with `findBy...` / `waitFor`.
- Radix Select: `click(getByRole("combobox"))` then `click(findByRole("option", { name }))`.
- Radix Dialog / AlertDialog / Sheet / DropdownMenu: click the trigger, then
  query inside `getByRole("dialog")` / `"alertdialog"` / `"menu"`.
- A pending state: make the action return a promise you resolve later (see
  the last test in `account-form.test.tsx`).
- Recharts: mock it. jsdom has no layout, so `ResponsiveContainer` renders
  nothing: `vi.mock("recharts", ...)` with small components that print their
  props, and assert on those.
- The Turnstile widget: mock `@marsidev/react-turnstile` with a button that
  calls `onSuccess("test-token")`.
- Server Component pages are async functions. Mock `@/lib/auth`
  (`requirePageRole`) and the service modules, then
  `render(await Page({ params: Promise.resolve({ traineeId: IDS.trainee }) }))`.
  Mock heavy child client components when the page test only needs to know
  they received the right props.

## When a line cannot be covered

First try harder: most "unreachable" lines are reachable with the right
mock. If a line truly cannot run under any test (for example a branch that
only exists to satisfy the type checker), mark it and say why:

```ts
/* v8 ignore next 3 -- Server Components cannot write cookies; Next.js throws here by design */
```

Never use an ignore to skip a test that is merely tedious.

Before reaching for an ignore, try these, in order:

1. **Rewrite the line so the dead branch is gone.** `part.charAt(0)` has no
   undefined case; `part[0]?.x ?? ""` does. Narrow a nullable value once
   (`const inviteCode = profile.invite_code`) and gate the JSX on it.
2. **Stub the child that hides the branch.** A parent's "already added" guard
   is unreachable through the real picker, which disables the button. Mock the
   picker and call `onPick` directly (see `tests/ui/builder/day-card-guard.test.tsx`).
3. **Use one `await`.** `cond ? await a() : await b()` makes v8 miscount the
   branch that follows. Write `await (cond ? a() : b())`.

Prefer `/* v8 ignore else */` or `/* v8 ignore if */` over `next`: they hide
one branch, not the whole statement.

## Proving the tests can fail

Coverage shows a line ran, not that a test checks it. After a large change,
break a few important lines by hand (flip a check, change a constant) and
confirm `npm test` goes red. The suite was checked this way with 18 faults
in security and data-handling code. One survived at first (a retry planned
after unmount, hidden because the test only looked after the timer had run),
so that test now checks the timer count straight away. All 18 are caught.

## Commands

```bash
npm test                    # everything except e2e
npm run test:coverage       # with the 100% gate; HTML report in coverage/
npx vitest run tests/unit/services --coverage --coverage.include='src/lib/services/**'   # one area
npm run test:e2e:stack && npm run test:e2e:app && npm run test:e2e   # browser tests, see README
```
