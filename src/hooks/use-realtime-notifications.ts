"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";
import { publicEnv } from "@/lib/env";
import type { AppNotification } from "@/lib/types";

interface RealtimeToken {
  accessToken: string;
  /** Unix seconds. */
  expiresAt: number | null;
}

/** Wait this long before trying again after a failed token request or connect: 5 s, 15 s, 30 s, then every minute. */
export const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000];

/** When to renew: one minute before expiry, never sooner than 30 s; 45 min when the expiry is unknown. */
export function refreshDelayMs(expiresAt: number | null, now: number = Date.now()): number {
  return expiresAt ? Math.max(30_000, expiresAt * 1000 - now - 60_000) : 45 * 60_000;
}

async function fetchToken(): Promise<RealtimeToken | null> {
  try {
    const response = await fetch("/api/v1/realtime-token", { cache: "no-store" });
    if (!response.ok) return null;
    return ((await response.json()) as { data?: RealtimeToken }).data ?? null;
  } catch {
    return null;
  }
}

/**
 * Calls `onInsert` the moment a new notification row is created for this
 * user (Supabase Realtime). The database's RLS policy decides what is
 * delivered, so a user only ever receives their own rows.
 *
 * The browser has no session of its own (cookies are HTTP-only). It asks
 * the server for a short-lived access token and renews it before it expires.
 * If the token request or the connect fails, it keeps trying with a growing
 * pause, so a brief outage does not leave live notifications dead until the
 * next reload.
 */
export function useRealtimeNotifications(userId: string, onInsert: (notification: AppNotification) => void) {
  const handler = useRef(onInsert);
  useEffect(() => {
    handler.current = onInsert;
  }, [onInsert]);

  useEffect(() => {
    if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let client: SupabaseClient | undefined;
    let subscribed = false;
    let failures = 0;

    const retryLater = () => {
      const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)];
      failures += 1;
      timer = setTimeout(connect, delay);
    };

    /** Gets a token, (re)connects with it, and plans the next renewal or retry. */
    const connect = async () => {
      const token = await fetchToken();
      if (cancelled) return;
      if (!token) return retryLater();

      try {
        client ??= createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        await client.realtime.setAuth(token.accessToken); // first connect or renewal
        if (cancelled) return; // the page went away while we were connecting
        if (!subscribed) {
          client
            .channel(`notifications:${userId}`)
            .on(
              "postgres_changes",
              { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
              (payload) => handler.current(payload.new as AppNotification),
            )
            .subscribe();
          subscribed = true;
        }
      } catch {
        // Creating the client or setting the token failed. Use the same retry
        // ladder, so live notifications come back without a reload. A channel
        // that errors or times out AFTER subscribe() is not handled here: the
        // Realtime client rejoins it itself (its own reconnect and rejoin
        // timers), and a second channel from us would deliver rows twice.
        if (!cancelled) retryLater();
        return;
      }

      failures = 0;
      timer = setTimeout(connect, refreshDelayMs(token.expiresAt));
    };

    void connect();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      void client?.removeAllChannels();
    };
  }, [userId]);
}
