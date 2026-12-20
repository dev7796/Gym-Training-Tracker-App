"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { badgeMeta } from "@/lib/badge-meta";

/** The few fields needed to celebrate. A full Badge row fits this shape. */
export interface CelebrationBadge {
  type: string;
  title: string;
  description?: string | null;
}

const CelebrationContext = createContext<(badges: CelebrationBadge[]) => void>(() => {});

/**
 * Call `celebrate(result.data.newBadges)` after an action that can unlock
 * badges. Shows a modal with confetti (one badge at a time) and a toast.
 */
export function useCelebrate() {
  return useContext(CelebrationContext);
}

const CONFETTI_COLORS = ["#4ade80", "#facc15", "#38bdf8", "#fb923c", "#f472b6", "#a78bfa"];

function Confetti() {
  // Fixed positions (no Math.random) so server and client render the same thing.
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 24 }, (_, index) => (
        <span
          key={index}
          className="confetti-piece"
          style={{
            left: `${(index * 37) % 100}%`,
            backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
            animationDelay: `${(index % 8) * 0.09}s`,
          }}
        />
      ))}
    </div>
  );
}

export function BadgeCelebrationProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<CelebrationBadge[]>([]);
  const current = queue[0];

  const celebrate = useCallback((badges: CelebrationBadge[]) => {
    if (!badges.length) return;
    for (const badge of badges) toast.success(`Badge unlocked: ${badge.title}`);
    setQueue((existing) => [...existing, ...badges]);
  }, []);

  const next = useCallback(() => setQueue((existing) => existing.slice(1)), []);
  const value = useMemo(() => celebrate, [celebrate]);
  const meta = current ? badgeMeta(current.type) : null;
  const Icon = meta?.icon;

  return (
    <CelebrationContext.Provider value={value}>
      {children}
      <Dialog open={Boolean(current)} onOpenChange={(open) => !open && next()}>
        <DialogContent className="overflow-hidden text-center sm:max-w-sm">
          {current && meta && Icon ? (
            <>
              <Confetti key={current.title + queue.length} />
              <DialogHeader className="items-center">
                <div className={`badge-pop mx-auto mb-2 flex size-20 items-center justify-center rounded-full ${meta.className}`}>
                  <Icon className="size-10" />
                </div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{meta.label}</p>
                <DialogTitle className="text-center text-xl">{current.title}</DialogTitle>
                <DialogDescription className="text-center">
                  {current.description ?? "Great work. Keep it going."}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="sm:justify-center">
                <Button onClick={next} className="w-full sm:w-auto">
                  {queue.length > 1 ? `Next (${queue.length - 1} more)` : "Nice!"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </CelebrationContext.Provider>
  );
}
