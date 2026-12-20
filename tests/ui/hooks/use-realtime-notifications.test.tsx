// @vitest-environment jsdom
// Covers src/hooks/use-realtime-notifications.ts: refreshDelayMs, the retry ladder on a
// failed token fetch, connect once a token arrives, token renewal (setAuth again, no
// re-subscribe), delivering a row to the latest handler, cleanup on unmount, the
// missing-env no-op, and both "unmount while connecting" guards.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppNotification } from "@/lib/types";

const pub = vi.hoisted(() => ({ url: "https://proj.supabase.co", key: "anon-key" }));
vi.mock("@/lib/env", () => ({
  publicEnv: {
    get supabaseUrl() {
      return pub.url;
    },
    get supabaseAnonKey() {
      return pub.key;
    },
  },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

import { createClient } from "@supabase/supabase-js";
import { refreshDelayMs, useRealtimeNotifications } from "@/hooks/use-realtime-notifications";

type Client = ReturnType<typeof createClient>;

const createClientMock = vi.mocked(createClient);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

let onCallback: ((payload: { new: AppNotification }) => void) | undefined;
let setAuth: ReturnType<typeof vi.fn>;
let subscribe: ReturnType<typeof vi.fn>;
let channel: ReturnType<typeof vi.fn>;
let removeAllChannels: ReturnType<typeof vi.fn>;

function makeClient() {
  setAuth = vi.fn(async () => {});
  subscribe = vi.fn();
  const on = vi.fn((_event: string, _config: unknown, cb: (p: { new: AppNotification }) => void) => {
    onCallback = cb;
    return { subscribe };
  });
  channel = vi.fn(() => ({ on }));
  removeAllChannels = vi.fn(async () => {});
  return { realtime: { setAuth }, channel, removeAllChannels } as unknown as Client;
}

/** fetch returns whatever the current `tokenResponse` says. */
let tokenResponse: () => Promise<Response>;
function okToken(token: { accessToken: string; expiresAt: number | null }) {
  return async () => new Response(JSON.stringify({ data: token }));
}

beforeEach(() => {
  pub.url = "https://proj.supabase.co";
  pub.key = "anon-key";
  onCallback = undefined;
  createClientMock.mockReset();
  createClientMock.mockImplementation(() => makeClient());
  tokenResponse = okToken({ accessToken: "tok-1", expiresAt: null });
  vi.stubGlobal("fetch", vi.fn(() => tokenResponse()));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("refreshDelayMs", () => {
  it("renews one minute before expiry, never sooner than 30s", () => {
    const now = 1_000_000;
    expect(refreshDelayMs(now / 1000 + 600, now)).toBe(600_000 - 60_000); // 9 min out
    expect(refreshDelayMs(now / 1000 + 70, now)).toBe(30_000); // clamped up to 30s
  });

  it("uses 45 minutes when the expiry is unknown", () => {
    expect(refreshDelayMs(null)).toBe(45 * 60_000);
  });
});

describe("useRealtimeNotifications", () => {
  it("does nothing when the public Supabase env is missing", () => {
    pub.url = "";
    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    expect(createClientMock).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("connects once a token arrives and subscribes to this user's channel", async () => {
    const onInsert = vi.fn();
    renderHook(() => useRealtimeNotifications("user-1", onInsert));
    await act(async () => {});

    expect(createClientMock).toHaveBeenCalledWith("https://proj.supabase.co", "anon-key", expect.anything());
    expect(setAuth).toHaveBeenCalledWith("tok-1");
    expect(channel).toHaveBeenCalledWith("notifications:user-1");
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  it("delivers a new row to the latest onInsert handler", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ cb }) => useRealtimeNotifications("user-1", cb), {
      initialProps: { cb: first },
    });
    await act(async () => {});

    rerender({ cb: second });
    const row = { id: "n1" } as unknown as AppNotification;
    act(() => onCallback!({ new: row }));

    expect(second).toHaveBeenCalledWith(row);
    expect(first).not.toHaveBeenCalled();
  });

  it("retries a failed token fetch with the growing delays, then connects", async () => {
    vi.useFakeTimers();
    const setTimeoutSpy = vi.spyOn(global, "setTimeout");
    tokenResponse = async () => new Response("", { status: 500 }); // not ok -> null token

    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0); // first attempt fails -> schedules 5s

    for (const expected of [5_000, 15_000, 30_000, 60_000, 60_000]) {
      const delays = setTimeoutSpy.mock.calls.map((c) => c[1]);
      expect(delays).toContain(expected);
      await vi.advanceTimersByTimeAsync(expected);
    }
    expect(createClientMock).not.toHaveBeenCalled();

    // A token now arrives on the next attempt -> it connects.
    tokenResponse = okToken({ accessToken: "tok-late", expiresAt: null });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(setAuth).toHaveBeenCalledWith("tok-late");
    vi.useRealTimers();
  });

  it("renews the token before expiry on the same client without re-subscribing", async () => {
    vi.useFakeTimers();
    tokenResponse = okToken({ accessToken: "tok-1", expiresAt: Math.floor(Date.now() / 1000) + 600 });
    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);
    expect(setAuth).toHaveBeenCalledTimes(1);

    tokenResponse = okToken({ accessToken: "tok-2", expiresAt: Math.floor(Date.now() / 1000) + 600 });
    await vi.advanceTimersByTimeAsync(refreshDelayMs(Math.floor(Date.now() / 1000) + 600));

    expect(setAuth).toHaveBeenLastCalledWith("tok-2");
    expect(setAuth).toHaveBeenCalledTimes(2);
    expect(channel).toHaveBeenCalledTimes(1); // same client, no new subscription
    expect(subscribe).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("returns null and retries when the token fetch throws", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("offline");
    }));
    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);
    expect(createClientMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000); // retried
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("treats a response with no data as no token", async () => {
    vi.useFakeTimers();
    tokenResponse = async () => new Response(JSON.stringify({}));
    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);
    expect(createClientMock).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("clears the timer and removes channels on unmount", async () => {
    const { unmount } = renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await act(async () => {});
    unmount();
    expect(removeAllChannels).toHaveBeenCalled();
  });

  it("does not subscribe when unmounted before the token fetch resolves", async () => {
    const gate = deferred<Response>();
    vi.stubGlobal("fetch", vi.fn(() => gate.promise));
    const { unmount } = renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    unmount(); // cancel before the fetch resolves
    await act(async () => {
      gate.resolve(new Response(JSON.stringify({ data: { accessToken: "x", expiresAt: null } })));
      await Promise.resolve();
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("does not subscribe when unmounted while setAuth is in flight", async () => {
    const authGate = deferred<void>();
    createClientMock.mockImplementation(() => {
      const client = makeClient();
      client.realtime.setAuth = vi.fn(() => authGate.promise) as never;
      setAuth = client.realtime.setAuth as never;
      return client;
    });
    const { unmount } = renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await act(async () => {}); // run connect up to the setAuth await
    expect(setAuth).toHaveBeenCalledTimes(1);

    unmount(); // cancel while setAuth is pending
    await act(async () => {
      authGate.resolve();
      await Promise.resolve();
    });
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("retries when the first connect fails, then subscribes exactly once", async () => {
    vi.useFakeTimers();
    let calls = 0;
    createClientMock.mockImplementation(() => {
      const client = makeClient();
      client.realtime.setAuth = vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error("socket refused");
      }) as never;
      setAuth = client.realtime.setAuth as never;
      return client;
    });

    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0); // setAuth rejects -> retry in 5s
    expect(subscribe).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(4_999);
    expect(setAuth).toHaveBeenCalledTimes(1); // not before the 5s pause is over
    await vi.advanceTimersByTimeAsync(1);

    expect(setAuth).toHaveBeenCalledTimes(2);
    expect(createClientMock).toHaveBeenCalledTimes(1); // the client is reused
    expect(subscribe).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("retries when creating the client throws", async () => {
    vi.useFakeTimers();
    createClientMock.mockImplementationOnce(() => {
      throw new Error("bad url");
    });

    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);
    expect(createClientMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(createClientMock).toHaveBeenCalledTimes(2);
    expect(subscribe).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("retries a failed renewal on the same channel and resets the ladder after success", async () => {
    vi.useFakeTimers();
    const soon = () => Math.floor(Date.now() / 1000) + 600;
    // Every token is fresh for 10 minutes from the moment it is issued.
    tokenResponse = () => okToken({ accessToken: "tok", expiresAt: soon() })();
    renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);
    expect(subscribe).toHaveBeenCalledTimes(1);

    // The renewal's setAuth fails once.
    setAuth.mockRejectedValueOnce(new Error("socket dropped"));
    await vi.advanceTimersByTimeAsync(refreshDelayMs(soon()));
    expect(setAuth).toHaveBeenCalledTimes(2);

    // It tries again after 5s, on the same client and channel.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(setAuth).toHaveBeenCalledTimes(3);
    expect(createClientMock).toHaveBeenCalledTimes(1);
    expect(channel).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);

    // After that success the ladder starts over: the next failure waits 5s, not 15s.
    setAuth.mockRejectedValueOnce(new Error("socket dropped again"));
    await vi.advanceTimersByTimeAsync(refreshDelayMs(soon()));
    expect(setAuth).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(setAuth).toHaveBeenCalledTimes(5);
    vi.useRealTimers();
  });

  it("plans no retry when unmounted while a failing connect is in flight", async () => {
    vi.useFakeTimers();
    let rejectAuth!: (error: Error) => void;
    createClientMock.mockImplementation(() => {
      const client = makeClient();
      client.realtime.setAuth = vi.fn(() => new Promise<void>((_, reject) => (rejectAuth = reject))) as never;
      setAuth = client.realtime.setAuth as never;
      return client;
    });
    const { unmount } = renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);
    expect(setAuth).toHaveBeenCalledTimes(1);

    unmount();
    const fetchCalls = vi.mocked(fetch).mock.calls.length;
    rejectAuth(new Error("socket refused"));
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0); // no retry is planned after the page went away

    await vi.advanceTimersByTimeAsync(120_000);
    expect(vi.mocked(fetch).mock.calls.length).toBe(fetchCalls); // and none runs
    expect(setAuth).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("plans no renewal when unmounted while a renewal is in flight", async () => {
    vi.useFakeTimers();
    const soon = () => Math.floor(Date.now() / 1000) + 600;
    tokenResponse = okToken({ accessToken: "tok-1", expiresAt: soon() });
    const { unmount } = renderHook(() => useRealtimeNotifications("user-1", vi.fn()));
    await vi.advanceTimersByTimeAsync(0);

    const gate = deferred<void>();
    setAuth.mockImplementationOnce(() => gate.promise);
    await vi.advanceTimersByTimeAsync(refreshDelayMs(soon()));
    expect(setAuth).toHaveBeenCalledTimes(2);

    unmount();
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);

    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
