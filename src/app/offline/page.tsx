import { WifiOff } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the service worker when a page is opened with no connection. */
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <span className="mb-4 flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <WifiOff className="size-7" aria-hidden />
      </span>
      <h1 className="text-xl font-semibold">You are offline</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        FitCoach needs a connection to load your plans and save logs. Reconnect and try again.
      </p>
      {/* A plain link (not a button with JS) so it works even if scripts did not load. */}
      <a href="/dashboard" className="mt-6 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
        Try again
      </a>
    </main>
  );
}
