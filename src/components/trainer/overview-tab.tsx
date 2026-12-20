"use client";

import { Award, Percent, Scale, TrendingDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { respondToLinkAction, saveTraineeDetailsAction } from "@/actions/roster";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import type { Measurement, TraineeDetails, TrainerTraineeLink, UnitSystem } from "@/lib/types";
import { formatWeight, fromCm, fromKg, lengthUnit, weightUnit } from "@/lib/units";

/** A single summary figure. */
function Tile({ icon: Icon, label, value }: { icon: typeof Scale; label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

/** The latest weight, body fat, net weight change and badge count, plus the baseline form. */
export function OverviewTab({
  traineeId,
  unitSystem,
  link,
  details,
  measurements,
  badgeCount,
}: {
  traineeId: string;
  unitSystem: UnitSystem;
  link: TrainerTraineeLink;
  details: TraineeDetails | null;
  measurements: Measurement[];
  badgeCount: number;
}) {
  const router = useRouter();

  const withWeight = measurements.filter((row) => row.weight_kg !== null);
  const latest = measurements[measurements.length - 1] ?? null;
  const firstWeight = withWeight[0]?.weight_kg ?? null;
  const lastWeight = withWeight[withWeight.length - 1]?.weight_kg ?? null;
  const changeKg = firstWeight !== null && lastWeight !== null ? lastWeight - firstWeight : null;
  const changeLabel =
    changeKg === null
      ? "–"
      : `${changeKg > 0 ? "+" : changeKg < 0 ? "−" : ""}${fromKg(Math.abs(changeKg), unitSystem)} ${weightUnit(unitSystem)}`;

  // Baseline form. Values are shown and sent in the trainer's unit; the server converts.
  const [height, setHeight] = useState(details?.height_cm != null ? String(fromCm(details.height_cm, unitSystem)) : "");
  const [targetWeight, setTargetWeight] = useState(
    details?.target_weight_kg != null ? String(fromKg(details.target_weight_kg, unitSystem)) : "",
  );
  const [fitnessGoals, setFitnessGoals] = useState(details?.fitness_goals ?? "");
  const [injuryNotes, setInjuryNotes] = useState(details?.injury_notes ?? "");
  const [equipmentNotes, setEquipmentNotes] = useState(details?.equipment_notes ?? "");
  const save = useAction(saveTraineeDetailsAction, { success: "Baseline saved" });
  const archive = useAction(respondToLinkAction);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile icon={Scale} label="Latest weight" value={formatWeight(latest?.weight_kg, unitSystem)} />
        <Tile
          icon={Percent}
          label="Body fat"
          value={latest?.body_fat_pct != null ? `${latest.body_fat_pct}%` : "–"}
        />
        <Tile icon={TrendingDown} label="Weight change" value={changeLabel} />
        <Tile icon={Award} label="Badges earned" value={String(badgeCount)} />
      </div>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Baseline</h2>
        <p className="text-sm text-muted-foreground">Goals, limits and the gear this trainee has access to.</p>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save.run({ traineeId, unitSystem, height, targetWeight, fitnessGoals, injuryNotes, equipmentNotes });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="baseline-height">Height ({lengthUnit(unitSystem)})</Label>
              <Input
                id="baseline-height"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={height}
                onChange={(event) => setHeight(event.target.value)}
              />
              {save.fieldErrors.height?.[0] ? <p className="text-xs text-destructive">{save.fieldErrors.height[0]}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="baseline-target">Target weight ({weightUnit(unitSystem)})</Label>
              <Input
                id="baseline-target"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={targetWeight}
                onChange={(event) => setTargetWeight(event.target.value)}
              />
              {save.fieldErrors.targetWeight?.[0] ? (
                <p className="text-xs text-destructive">{save.fieldErrors.targetWeight[0]}</p>
              ) : null}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="baseline-goals">Fitness goals</Label>
            <Textarea
              id="baseline-goals"
              value={fitnessGoals}
              maxLength={2000}
              rows={2}
              placeholder="What this trainee wants to achieve."
              onChange={(event) => setFitnessGoals(event.target.value)}
            />
            {save.fieldErrors.fitnessGoals?.[0] ? (
              <p className="text-xs text-destructive">{save.fieldErrors.fitnessGoals[0]}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="baseline-injury">Injury notes</Label>
            <Textarea
              id="baseline-injury"
              value={injuryNotes}
              maxLength={2000}
              rows={2}
              placeholder="Anything to train around."
              onChange={(event) => setInjuryNotes(event.target.value)}
            />
            {save.fieldErrors.injuryNotes?.[0] ? (
              <p className="text-xs text-destructive">{save.fieldErrors.injuryNotes[0]}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="baseline-equipment">Equipment notes</Label>
            <Textarea
              id="baseline-equipment"
              value={equipmentNotes}
              maxLength={2000}
              rows={2}
              placeholder="Home gym, commercial gym, bands only..."
              onChange={(event) => setEquipmentNotes(event.target.value)}
            />
            {save.fieldErrors.equipmentNotes?.[0] ? (
              <p className="text-xs text-destructive">{save.fieldErrors.equipmentNotes[0]}</p>
            ) : null}
          </div>
          <Button type="submit" size="lg" disabled={save.pending}>
            {save.pending ? "Saving..." : "Save baseline"}
          </Button>
        </form>
      </section>

      <section className="rounded-xl border border-destructive/30 p-4">
        <h2 className="text-sm font-semibold text-destructive">Archive trainee</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Removes them from your active roster. Their history is kept, but you stop coaching them.
        </p>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" className="mt-3" disabled={archive.pending}>
              {archive.pending ? "Archiving..." : "Archive trainee"}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive this trainee?</AlertDialogTitle>
              <AlertDialogDescription>
                They move off your active roster. You can&apos;t open their profile or log sessions for them afterwards.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={async () => {
                  const result = await archive.run({ linkId: link.id, decision: "archived" });
                  if (result.ok) router.push("/trainer");
                }}
              >
                Archive
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </div>
  );
}
