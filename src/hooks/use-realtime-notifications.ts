"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef } from "react";
import { publicEnv } from "@/lib/env";
import type { AppNotification } from "@/lib/types";

interface TokenResponse {
  data?: { accessToken: string; expiresAt: number | null };
}

async function fetchToken(): Promise<TokenResponse["data"] | null> {
  try {
    const response = await fetch("/api/v1/realtime-token", { cache: "no-store" });
    if (!response.ok) return null;
    return ((await response.json()) as TokenResponse).data ?? null;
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
 */
export function useRealtimeNotifications(userId: string, onInsert: (notification: AppNotification) => void) {
  const handler = useRef(onInsert);
  useEffect(() => {
    handler.current = onInsert;
  }, [onInsert]);

  useEffect(() => {
    if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) return;

    let cancelled = false;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let client: SupabaseClient | undefined;

    const scheduleRefresh = (expiresAt: number | null) => {
      // Renew one minute before expiry; retry in 30 s if the clock math is off.
      const delay = expiresAt ? Math.max(30_000, expiresAt * 1000 - Date.now() - 60_000) : 45 * 60_000;
      refreshTimer = setTimeout(async () => {
        const token = await fetchToken();
        if (cancelled || !client) return;
        if (token) await client.realtime.setAuth(token.accessToken);
        scheduleRefresh(token?.expiresAt ?? null);
      }, delay);
    };

    (async () => {
      const token = await fetchToken();
      if (cancelled || !token) return;

      client = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      await client.realtime.setAuth(token.accessToken);

      client
        .channel(`notifications:${userId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload) => handler.current(payload.new as AppNotification),
        )
        .subscribe();

      scheduleRefresh(token.expiresAt);
    })();

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      void client?.removeAllChannels();
    };
  }, [userId]);
}
