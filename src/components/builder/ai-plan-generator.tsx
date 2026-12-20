"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { saveGeneratedPlanAction } from "@/actions/plans";
import { Captcha } from "@/components/captcha";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAction } from "@/hooks/use-action";
import type { GeneratedPlan } from "@/lib/ai/plan-utils";
import type { Exercise, UnitSystem } from "@/lib/types";
import { formatLength, formatWeight } from "@/lib/units";
import { AiPlanEditor } from "./ai-plan-editor";

type Experience = "beginner" | "intermediate" | "advanced";

interface Facts {
  heightCm: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  goals: string | null;
  injuries: string | null;
  equipment: string | null;
}

/** AI plan generator: show the facts, collect options, call the endpoint, edit, save. */
export function AiPlanGenerator({
  traineeId,
  traineeName,
  facts,
  unitSystem,
  exercises,
}: {
  traineeId: string;
  traineeName: string;
  facts: Facts;
  unitSystem: UnitSystem;
  exercises: Exercise[];
}) {
  const router = useRouter();
  const [daysPerWeek, setDaysPerWeek] = useState("3");
  const [sessionMinutes, setSessionMinutes] = useState("60");
  const [experience, setExperience] = useState<Experience>("beginner");
  const [focus, setFocus] = useState("");
  const [token, setToken] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<GeneratedPlan | null>(null);
  const save = useAction(saveGeneratedPlanAction, { success: "Draft plan saved" });

  const hasContext = Boolean(facts.goals || facts.injuries || facts.equipment);

  async function generate() {
    if (!token) {
      toast.error("Complete the security check first.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/ai/generate-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          traineeId,
          daysPerWeek: Number(daysPerWeek),
          sessionMinutes: Number(sessionMinutes),
          experience,
          focus: focus || undefined,
          captchaToken: token,
        }),
      });
      const body = (await response.json()) as { data?: GeneratedPlan; error?: { message?: string } };
      if (!response.ok || !body.data) {
        const message = body.error?.message ?? "Could not generate a plan. Try again.";
        toast.error(message);
        return;
      }
      setDraft(body.data);
    } catch {
      toast.error("Could not reach the AI service. Check your connection.");
    } finally {
      setLoading(false);
      setToken(undefined);
      setAttempt((value) => value + 1); // a token works once
    }
  }

  async function handleSave() {
    /* v8 ignore next -- handleSave is only called from the Save button, which renders only when a draft exists */
    if (!draft) return;
    const result = await save.run({
      traineeId,
      title: draft.title,
      notes: draft.summary || undefined,
      source: "ai",
      days: draft.days.map((day, index) => ({
        dayNumber: index + 1,
        title: day.title,
        focus: day.focus || undefined,
        exercises: day.exercises.map((item) => ({
          exerciseId: item.exerciseId,
          targetSets: item.targetSets,
          targetReps: item.targetReps,
          restSeconds: item.restSeconds,
          notes: item.notes || undefined,
        })),
      })),
    });
    if (result.ok) router.push(`/trainer/trainees/${traineeId}/plans/${result.data.id}`);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>What the AI will use</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
            <Fact label="Height" value={formatLength(facts.heightCm, unitSystem)} />
            <Fact label="Weight" value={formatWeight(facts.weightKg, unitSystem)} />
            <Fact label="Body fat" value={facts.bodyFatPct === null ? "–" : `${facts.bodyFatPct}%`} />
          </dl>
          <FactBlock label="Goals" value={facts.goals} />
          <FactBlock label="Injuries / limitations" value={facts.injuries} />
          <FactBlock label="Equipment" value={facts.equipment} />
          {!hasContext ? (
            <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              No goals, injuries or equipment are on file, so the plan will be generic.{" "}
              <Link href={`/trainer/trainees/${traineeId}`} className="text-primary hover:underline">
                Fill in {traineeName}&apos;s profile
              </Link>{" "}
              for a more tailored plan.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {!draft ? (
        <Card>
          <CardHeader>
            <CardTitle>Plan options</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void generate();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ai-days">Days per week</Label>
                  <Select value={daysPerWeek} onValueChange={setDaysPerWeek} disabled={loading}>
                    <SelectTrigger id="ai-days" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                        <SelectItem key={value} value={String(value)}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-minutes">Session length (min)</Label>
                  <Input
                    id="ai-minutes"
                    type="number"
                    inputMode="decimal"
                    min={20}
                    max={120}
                    step={5}
                    value={sessionMinutes}
                    disabled={loading}
                    onChange={(event) => setSessionMinutes(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ai-experience">Experience</Label>
                  <Select
                    value={experience}
                    onValueChange={(value) => setExperience(value as Experience)}
                    disabled={loading}
                  >
                    <SelectTrigger id="ai-experience" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="beginner">Beginner</SelectItem>
                      <SelectItem value="intermediate">Intermediate</SelectItem>
                      <SelectItem value="advanced">Advanced</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ai-focus">Focus (optional)</Label>
                <Input
                  id="ai-focus"
                  value={focus}
                  maxLength={200}
                  placeholder="Build the posterior chain, keep knees happy…"
                  disabled={loading}
                  onChange={(event) => setFocus(event.target.value)}
                />
              </div>

              <Captcha key={attempt} onToken={setToken} />

              <Button type="submit" size="lg" className="min-h-11 w-full sm:w-auto" disabled={loading || !token}>
                <Sparkles /> {loading ? "Generating…" : "Generate AI Plan"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {loading ? <PlanSkeleton /> : null}

      {draft && !loading ? (
        <div className="space-y-4">
          <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
            Review and edit this draft. Nothing is shared with {traineeName} until you save the draft and then share
            it from the plan builder.
          </p>
          <AiPlanEditor draft={draft} exercises={exercises} onChange={setDraft} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSave} disabled={save.pending || draft.days.length === 0}>
              {save.pending ? "Saving…" : "Save to draft plan"}
            </Button>
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => {
                setDraft(null);
                setAttempt((value) => value + 1);
              }}
            >
              Regenerate
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Discard
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function FactBlock({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm">{value?.trim() ? value : "Not provided"}</p>
    </div>
  );
}

function PlanSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-6 w-40" />
      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="space-y-2 rounded-xl border p-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ))}
      <p className="text-center text-sm text-muted-foreground">Drafting the plan… this can take 10–30 seconds.</p>
    </div>
  );
}
