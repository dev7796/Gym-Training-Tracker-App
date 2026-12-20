"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { addMeasurementAction, deleteMeasurementAction } from "@/actions/measurements";
import { useCelebrate } from "@/components/badge-celebration";
import { MeasurementCharts } from "@/components/measurement-charts";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/hooks/use-action";
import { dateInputToIso, formatDate, todayIsoDate } from "@/lib/format";
import type { Measurement, UnitSystem } from "@/lib/types";
import { fromCm, fromKg, lengthUnit, weightUnit } from "@/lib/units";

/** Today's date as yyyy-mm-dd for the date input default. */
function today(): string {
  return todayIsoDate();
}

const EMPTY = { weight: "", bodyFatPct: "", chest: "", waist: "", hips: "", arms: "", thighs: "", notes: "" };
type FormState = typeof EMPTY;
type NumericField = Exclude<keyof FormState, "notes">;

/** Delete one measurement row, behind a confirm dialog. */
function DeleteMeasurement({ measurementId }: { measurementId: string }) {
  const remove = useAction(deleteMeasurementAction, { success: "Measurement deleted" });
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Delete measurement" disabled={remove.pending}>
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this measurement?</AlertDialogTitle>
          <AlertDialogDescription>This removes the entry from the history and the charts.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void remove.run({ measurementId })}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Record a new check-in, graph the history, and show every past entry. */
export function MeasurementsTab({
  traineeId,
  unitSystem,
  measurements,
}: {
  traineeId: string;
  unitSystem: UnitSystem;
  measurements: Measurement[];
}) {
  const celebrate = useCelebrate();
  const [date, setDate] = useState(today());
  const [form, setForm] = useState<FormState>(EMPTY);
  const save = useAction(addMeasurementAction, { success: "Measurement saved" });
  const set = (key: keyof FormState, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const wUnit = weightUnit(unitSystem);
  const lUnit = lengthUnit(unitSystem);
  const tapeFields: { key: NumericField; label: string; unit: string }[] = [
    { key: "weight", label: "Weight", unit: wUnit },
    { key: "bodyFatPct", label: "Body fat", unit: "%" },
    { key: "chest", label: "Chest", unit: lUnit },
    { key: "waist", label: "Waist", unit: lUnit },
    { key: "hips", label: "Hips", unit: lUnit },
    { key: "arms", label: "Arms", unit: lUnit },
    { key: "thighs", label: "Thighs", unit: lUnit },
  ];

  // Newest first for the table; the charts take the list oldest first.
  const history = [...measurements].reverse();
  const length = (value: number | null) => (value === null ? "–" : `${fromCm(value, unitSystem)}`);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-semibold">Add measurement</h2>
        <form
          className="mt-4 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await save.run({
              traineeId,
              unitSystem,
              measuredAt: date ? dateInputToIso(date) : undefined,
              weight: form.weight,
              bodyFatPct: form.bodyFatPct,
              chest: form.chest,
              waist: form.waist,
              hips: form.hips,
              arms: form.arms,
              thighs: form.thighs,
              notes: form.notes,
            });
            if (result.ok) {
              setForm(EMPTY);
              setDate(today());
              celebrate(result.data.newBadges);
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-date">Date</Label>
              <Input id="m-date" type="date" max={today()} value={date} onChange={(event) => setDate(event.target.value)} />
              {save.fieldErrors.measuredAt?.[0] ? (
                <p className="text-xs text-destructive">{save.fieldErrors.measuredAt[0]}</p>
              ) : null}
            </div>
            {tapeFields.map((field) => (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={`m-${field.key}`}>
                  {field.label} <span className="text-muted-foreground">({field.unit})</span>
                </Label>
                <Input
                  id={`m-${field.key}`}
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={form[field.key]}
                  onChange={(event) => set(field.key, event.target.value)}
                />
                {save.fieldErrors[field.key]?.[0] ? (
                  <p className="text-xs text-destructive">{save.fieldErrors[field.key][0]}</p>
                ) : null}
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-notes">Notes</Label>
            <Textarea
              id="m-notes"
              value={form.notes}
              maxLength={1000}
              rows={2}
              placeholder="How the check-in went."
              onChange={(event) => set("notes", event.target.value)}
            />
          </div>
          <Button type="submit" size="lg" disabled={save.pending}>
            {save.pending ? "Saving..." : "Save measurement"}
          </Button>
        </form>
      </section>

      <MeasurementCharts measurements={measurements} unitSystem={unitSystem} />

      {history.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">History</h2>
          <div className="rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Weight ({wUnit})</TableHead>
                  <TableHead>Body fat</TableHead>
                  <TableHead>Chest ({lUnit})</TableHead>
                  <TableHead>Waist ({lUnit})</TableHead>
                  <TableHead>Hips ({lUnit})</TableHead>
                  <TableHead>Arms ({lUnit})</TableHead>
                  <TableHead>Thighs ({lUnit})</TableHead>
                  <TableHead className="sr-only">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{formatDate(row.measured_at)}</TableCell>
                    <TableCell className="tabular-nums">{row.weight_kg === null ? "–" : fromKg(row.weight_kg, unitSystem)}</TableCell>
                    <TableCell className="tabular-nums">{row.body_fat_pct === null ? "–" : `${row.body_fat_pct}%`}</TableCell>
                    <TableCell className="tabular-nums">{length(row.chest_cm)}</TableCell>
                    <TableCell className="tabular-nums">{length(row.waist_cm)}</TableCell>
                    <TableCell className="tabular-nums">{length(row.hips_cm)}</TableCell>
                    <TableCell className="tabular-nums">{length(row.arms_cm)}</TableCell>
                    <TableCell className="tabular-nums">{length(row.thighs_cm)}</TableCell>
                    <TableCell className="text-right">
                      <DeleteMeasurement measurementId={row.id} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
