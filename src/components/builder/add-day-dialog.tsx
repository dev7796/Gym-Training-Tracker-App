"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { addDayAction } from "@/actions/plans";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { defaultDayTitle, FieldError, WEEKDAYS } from "./shared";

const NO_WEEKDAY = "none";

/** Adds the next free day (1-14) to the plan, with an optional weekday and focus. */
export function AddDayDialog({ planId, nextDayNumber }: { planId: string; nextDayNumber: number | null }) {
  const [open, setOpen] = useState(false);
  const [weekday, setWeekday] = useState<string>(NO_WEEKDAY);
  const [title, setTitle] = useState(() => defaultDayTitle(nextDayNumber ?? 1));
  const [titleTouched, setTitleTouched] = useState(false);
  const [focus, setFocus] = useState("");
  const add = useAction(addDayAction, { success: "Day added" });

  // Keep the default title in sync with the weekday choice until the user edits it.
  function pickWeekday(value: string) {
    setWeekday(value);
    if (!titleTouched && nextDayNumber) {
      setTitle(defaultDayTitle(nextDayNumber, value === NO_WEEKDAY ? null : Number(value)));
    }
  }

  const full = nextDayNumber === null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        /* v8 ignore next -- the trigger is disabled when nextDayNumber is null, so it is always set when the dialog opens */
        if (next && nextDayNumber) {
          setTitle(defaultDayTitle(nextDayNumber));
          setTitleTouched(false);
          setWeekday(NO_WEEKDAY);
          setFocus("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" disabled={full}>
          <Plus /> Add day
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a day</DialogTitle>
          <DialogDescription>
            {full ? "This plan already has the maximum of 14 days." : `This will be day ${nextDayNumber}.`}
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            /* v8 ignore next -- the dialog cannot open when nextDayNumber is null (the trigger is disabled) */
            if (!nextDayNumber) return;
            const result = await add.run({
              planId,
              dayNumber: nextDayNumber,
              title,
              weekday: weekday === NO_WEEKDAY ? undefined : Number(weekday),
              focus: focus || undefined,
            });
            if (result.ok) setOpen(false);
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="day-weekday">Weekday (optional)</Label>
            <Select value={weekday} onValueChange={pickWeekday}>
              <SelectTrigger id="day-weekday" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_WEEKDAY}>No weekday</SelectItem>
                {WEEKDAYS.map((label, index) => (
                  <SelectItem key={label} value={String(index)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="day-title">Title</Label>
            <Input
              id="day-title"
              value={title}
              maxLength={80}
              required
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleTouched(true);
              }}
            />
            <FieldError messages={add.fieldErrors.title} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="day-focus">Focus (optional)</Label>
            <Input
              id="day-focus"
              value={focus}
              maxLength={120}
              placeholder="Push, legs, conditioning…"
              onChange={(event) => setFocus(event.target.value)}
            />
            <FieldError messages={add.fieldErrors.focus} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={add.pending || full}>
              {add.pending ? "Adding…" : "Add day"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
