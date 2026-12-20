"use client";

import { Check, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { checkTrainerCodeAction, searchTrainersAction } from "@/actions/auth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { initials } from "@/components/user-menu";
import type { PublicTrainer } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The trainer a trainee picked. `id` is what gets saved. */
export interface PickedTrainer {
  id: string;
  full_name: string;
  username: string;
}

/**
 * Lets a trainee choose a trainer in one of two ways:
 *   1. search the public trainer directory, or
 *   2. type a trainer's invite code or username.
 * Used on the sign-up page and on the trainee home page.
 */
export function TrainerPicker({
  value,
  onChange,
}: {
  value: PickedTrainer | null;
  onChange: (trainer: PickedTrainer | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicTrainer[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  // Search the directory as the user types (300 ms pause, so we do not flood the server).
  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      const result = await searchTrainersAction({ q: query });
      if (cancelled) return;
      setSearching(false);
      if (result.ok) {
        setResults(result.data);
        setSearchError(null);
      } else {
        setSearchError(result.error);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  async function checkCode() {
    setChecking(true);
    setCodeError(null);
    const result = await checkTrainerCodeAction({ q: code });
    setChecking(false);
    if (!result.ok) return setCodeError(result.error);
    if (!result.data) return setCodeError("No trainer matches that code or username.");
    onChange(result.data);
  }

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-primary/50 bg-primary/5 p-3">
        <Avatar className="size-9">
          <AvatarFallback className="text-xs">{initials(value.full_name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{value.full_name}</p>
          <p className="truncate text-xs text-muted-foreground">@{value.username} · will get your request</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          <X /> Change
        </Button>
      </div>
    );
  }

  return (
    <Tabs defaultValue="directory">
      <TabsList className="w-full">
        <TabsTrigger value="directory" className="flex-1">
          Find a trainer
        </TabsTrigger>
        <TabsTrigger value="code" className="flex-1">
          I have a code
        </TabsTrigger>
      </TabsList>

      <TabsContent value="directory" className="space-y-2 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search trainers by name or username"
            placeholder="Search by name or username"
            className="pl-9"
            value={query}
            maxLength={60}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {searchError ? <p className="text-xs text-destructive">{searchError}</p> : null}
        <ul className="max-h-56 space-y-1 overflow-y-auto" aria-busy={searching}>
          {results.map((trainer) => (
            <li key={trainer.id}>
              <button
                type="button"
                onClick={() => onChange(trainer)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors hover:bg-muted",
                )}
              >
                <Avatar className="size-9">
                  <AvatarFallback className="text-xs">{initials(trainer.full_name)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{trainer.full_name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    @{trainer.username}
                    {trainer.specialties ? ` · ${trainer.specialties}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!searching && !results.length && !searchError ? (
            <li className="py-4 text-center text-sm text-muted-foreground">
              No trainers found. Try another name, or use an invite code.
            </li>
          ) : null}
        </ul>
      </TabsContent>

      <TabsContent value="code" className="space-y-2 pt-3">
        <Label htmlFor="trainer-code">Invite code or trainer username</Label>
        <div className="flex gap-2">
          <Input
            id="trainer-code"
            placeholder="e.g. 8F3A21BC or coach_alex"
            value={code}
            maxLength={40}
            autoCapitalize="none"
            autoCorrect="off"
            onChange={(event) => setCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (code.trim()) void checkCode();
              }
            }}
          />
          <Button type="button" variant="secondary" disabled={!code.trim() || checking} onClick={() => void checkCode()}>
            <Check /> {checking ? "Checking..." : "Check"}
          </Button>
        </div>
        {codeError ? <p className="text-xs text-destructive">{codeError}</p> : null}
      </TabsContent>
    </Tabs>
  );
}
