import { ChartLine, ClipboardList, Dumbbell, ShieldCheck, Sparkles, Trophy } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { publicEnv } from "@/lib/env";

const FEATURES = [
  {
    icon: Sparkles,
    title: "AI workout plans",
    text: "Draft a day-by-day plan from a trainee's goals and notes, then edit it your way.",
  },
  {
    icon: ClipboardList,
    title: "Plan builder",
    text: "Pick exercises by muscle group, set sets, reps and rest, and share when ready.",
  },
  {
    icon: ChartLine,
    title: "Bi-weekly metrics",
    text: "Weight, body fat and tape measurements on clear progress graphs.",
  },
  {
    icon: Dumbbell,
    title: "Live session log",
    text: "Log every set on your phone and see the last and best lift next to it.",
  },
  {
    icon: Trophy,
    title: "Automatic badges",
    text: "Personal records, weight milestones and streaks are celebrated for you.",
  },
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Trainees see only their own data. Trainers see only their own roster.",
  },
];

/** Public landing page. */
export default function LandingPage() {
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col">
      <header className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4">
        <span className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Dumbbell className="size-4" aria-hidden />
          </span>
          {publicEnv.appName}
        </span>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Log in</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4">
        <section className="py-14 text-center sm:py-20">
          <p className="mb-3 text-sm font-medium text-primary">For personal trainers and their clients</p>
          <h1 className="mx-auto max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Coach every client like they are your only one
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground">
            Build plans, track body metrics every two weeks, log lifts live in the gym, and let progress badges do the
            cheering.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link href="/signup">Get started free</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
              <Link href="/login">I already have an account</Link>
            </Button>
          </div>
        </section>

        <section aria-label="Features" className="grid gap-4 pb-16 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="rounded-xl border bg-card p-5">
              <span className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <feature.icon className="size-5" aria-hidden />
              </span>
              <h2 className="font-medium">{feature.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{feature.text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        {publicEnv.appName} · Workout plans are drafts for a qualified trainer to review. Not medical advice.
      </footer>
    </div>
  );
}
