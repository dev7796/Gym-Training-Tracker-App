// Covers src/lib/supabase/{server,admin,cookies}.ts: the cookie-session client's getAll
// and setAll (success + the Server-Component read-only swallow), the Bearer and anon
// clients, the service-role admin client, and the secure-cookie production branch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ssr = vi.hoisted(() => ({ captured: null as null | { getAll: () => unknown; setAll: (c: unknown[]) => void } }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url: string, _key: string, opts: { cookies: typeof ssr.captured }) => {
    ssr.captured = opts.cookies;
    return "SSR_CLIENT";
  }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn((url: string, key: string, options: unknown) => ({ url, key, options })),
}));

const store = vi.hoisted(() => ({ getAll: vi.fn(() => [] as unknown[]), set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => store) }));

vi.mock("@/lib/env", () => ({
  assertPublicEnv: vi.fn(),
  publicEnv: { supabaseUrl: "https://proj.supabase.co", supabaseAnonKey: "anon-key" },
}));
vi.mock("@/lib/env.server", () => ({ serverEnv: { supabaseServiceRoleKey: "service-role-key" } }));

import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { assertPublicEnv } from "@/lib/env";
import { createAnonClient, createBearerClient, createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const assertMock = vi.mocked(assertPublicEnv);
const supaClientMock = vi.mocked(createSupabaseClient);

beforeEach(() => {
  ssr.captured = null;
  store.getAll.mockReset();
  store.getAll.mockReturnValue([]);
  store.set.mockReset();
  assertMock.mockClear();
  supaClientMock.mockClear();
  (createServerClient as unknown as { mockClear: () => void }).mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("createClient (cookie session)", () => {
  it("asserts env, reads cookies via getAll, and writes them httpOnly via setAll", async () => {
    store.getAll.mockReturnValue([{ name: "sb", value: "v" }]);
    const client = await createClient();
    expect(client).toBe("SSR_CLIENT");
    expect(assertMock).toHaveBeenCalled();

    const cookies = ssr.captured!;
    expect(cookies.getAll()).toEqual([{ name: "sb", value: "v" }]);

    cookies.setAll([{ name: "sb-access", value: "tok", options: { maxAge: 10 } }] as never);
    expect(store.set).toHaveBeenCalledWith("sb-access", "tok", {
      maxAge: 10,
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
    });
  });

  it("swallows the write error from a read-only Server Component context", async () => {
    await createClient();
    store.set.mockImplementation(() => {
      throw new Error("Cookies can only be modified in a Server Action");
    });
    expect(() => ssr.captured!.setAll([{ name: "sb", value: "v", options: {} }] as never)).not.toThrow();
  });
});

describe("createBearerClient and createAnonClient", () => {
  it("builds a Bearer client that forwards the Authorization header", () => {
    const client = createBearerClient("tok-123") as unknown as { options: { global: { headers: Record<string, string> } } };
    expect(assertMock).toHaveBeenCalled();
    expect(client.options.global.headers.Authorization).toBe("Bearer tok-123");
    expect(supaClientMock).toHaveBeenCalledWith("https://proj.supabase.co", "anon-key", expect.anything());
  });

  it("builds an anon client with no persisted session", () => {
    const client = createAnonClient() as unknown as { options: { auth: { persistSession: boolean } } };
    expect(client.options.auth.persistSession).toBe(false);
  });
});

describe("createAdminClient", () => {
  it("uses the service-role key and a session-less config", () => {
    const client = createAdminClient() as unknown as { key: string; options: { auth: { persistSession: boolean } } };
    expect(client.key).toBe("service-role-key");
    expect(client.options.auth.persistSession).toBe(false);
    expect(assertMock).toHaveBeenCalled();
  });
});

describe("AUTH_COOKIE_OPTIONS secure flag", () => {
  it("is not secure outside production", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "development");
    const { AUTH_COOKIE_OPTIONS } = await import("@/lib/supabase/cookies");
    expect(AUTH_COOKIE_OPTIONS).toMatchObject({ httpOnly: true, secure: false, sameSite: "lax", path: "/" });
    vi.unstubAllEnvs();
  });

  it("is secure in production", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    const { AUTH_COOKIE_OPTIONS } = await import("@/lib/supabase/cookies");
    expect(AUTH_COOKIE_OPTIONS.secure).toBe(true);
    vi.unstubAllEnvs();
  });
});
