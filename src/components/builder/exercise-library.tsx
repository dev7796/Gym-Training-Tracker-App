"use client";

import { Dumbbell, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORY_LABELS, type Exercise, type MuscleCategory } from "@/lib/types";
import { ExerciseCard } from "./exercise-card";
import { PICKER_CATEGORIES } from "./shared";

type Filter = "all" | MuscleCategory;

/** The exercise library: category chips, search, a "my exercises" toggle, grid. */
export function ExerciseLibrary({ exercises, trainerId }: { exercises: Exercise[]; trainerId: string }) {
  const [category, setCategory] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [mineOnly, setMineOnly] = useState(false);

  const isCustom = (exercise: Exercise) => !exercise.is_global && exercise.created_by === trainerId;

  const counts = useMemo(() => {
    const map = new Map<MuscleCategory, number>();
    for (const exercise of exercises) map.set(exercise.category, (map.get(exercise.category) ?? 0) + 1);
    return map;
  }, [exercises]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return exercises.filter(
      (exercise) =>
        (category === "all" || exercise.category === category) &&
        (!needle || exercise.name.toLowerCase().includes(needle)) &&
        (!mineOnly || isCustom(exercise)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercises, category, query, mineOnly, trainerId]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          placeholder="Search exercises"
          aria-label="Search exercises"
          className="pl-8"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Button variant={category === "all" ? "default" : "outline"} size="sm" onClick={() => setCategory("all")}>
          All ({exercises.length})
        </Button>
        {PICKER_CATEGORIES.map((item) => (
          <Button
            key={item}
            variant={category === item ? "default" : "outline"}
            size="sm"
            onClick={() => setCategory(item)}
          >
            {CATEGORY_LABELS[item]} ({counts.get(item) ?? 0})
          </Button>
        ))}
        <Button variant={mineOnly ? "default" : "outline"} size="sm" onClick={() => setMineOnly((value) => !value)}>
          My exercises
        </Button>
      </div>

      {filtered.length ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((exercise) => (
            <ExerciseCard key={exercise.id} exercise={exercise} isCustom={isCustom(exercise)} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Dumbbell}
          title="No exercises found"
          description={mineOnly ? "You have not added any custom exercises yet." : "Try a different search or category."}
        />
      )}
    </div>
  );
}
