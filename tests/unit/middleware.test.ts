// Covers src/middleware.ts: HTTPS redirect, per-request CSP nonce, Supabase cookie
// refresh (no-store default + httpOnly rewrite + library headers win), and the
// signed-in/out redirects. IS_PRODUCTION and env are read at import time, so each
// group stubs env, resets modules, and dynamically imports the middleware.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const genai = vi.hoisted(() => ({ captured: null as null | { getAll: () => unknown; setAll: (c: unknown[], h?: Record<string, string>) => void }, user: null as unknown }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn((_url: string, _key: string, options: { cookies: typeof genai.captured }) => {
    genai.captured = options.cookies;
    return { auth: { getUser: vi.fn(async () => ({ data: { user: genai.user } })) } };
  }),
}));

function request(url: string, headers: Record<string, string> = {}) {
  return new NextRequest(new Request(url, { headers }));
}

async function load(env: Record<string, string | undefined> = {}) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", env.NODE_ENV ?? "test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", env.NEXT_PUBLIC_SUPABASE_URL ?? "https://proj.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "anon-key");
  return (await import("@/middleware")).middleware;
}

beforeEach(() => {
  genai.captured = null;
  genai.user = null;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("HTTPS enforcement", () => {
  it("redirects http to https in production for a non-localhost host (308)", async () => {
    const middleware = await load({ NODE_ENV: "production" });
    const response = await middleware(request("https://app.example.com/trainer", { "x-forwarded-proto": "http" }));
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("https://app.example.com/trainer");
  });

  it("does not redirect localhost even in production", async () => {
    const middleware = await load({ NODE_ENV: "production" });
    const response = await middleware(request("http://localhost:3000/dashboard", { "x-forwarded-proto": "http" }));
    expect(response.status).not.toBe(308);
  });

  it("does not redirect 127.0.0.1 even in production", async () => {
    const middleware = await load({ NODE_ENV: "production" });
    const response = await middleware(request("http://127.0.0.1:3000/dashboard", { "x-forwarded-proto": "http" }));
    expect(response.status).not.toBe(308);
  });
});

describe("Content-Security-Policy", () => {
  it("sets a fresh nonce each request and includes the Supabase http and ws origins", async () => {
    const middleware = await load();
    const first = (await middleware(request("https://app.example.com/"))).headers.get("content-security-policy")!;
    const second = (await middleware(request("https://app.example.com/"))).headers.get("content-security-policy")!;

    const nonce = (csp: string) => csp.match(/'nonce-([^']+)'/)![1];
    expect(nonce(first)).not.toBe(nonce(second));
    expect(first).toContain("https://proj.supabase.co");
    expect(first).toContain("wss://proj.supabase.co");
    expect(first).toContain("'strict-dynamic'");
  });

  it("allows 'unsafe-eval' outside production and forbids it in production", async () => {
    const dev = await load({ NODE_ENV: "development" });
    expect((await dev(request("https://app.example.com/"))).headers.get("content-security-policy")).toContain(
      "'unsafe-eval'",
    );

    const prod = await load({ NODE_ENV: "production" });
    const prodCsp = (await prod(request("https://app.example.com/", { "x-forwarded-proto": "https" }))).headers.get(
      "content-security-policy",
    )!;
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).toContain("upgrade-insecure-requests");
  });

  it("uses ws:// (not wss://) when the Supabase URL is plain http", async () => {
    const middleware = await load({ NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" });
    const csp = (await middleware(request("https://app.example.com/"))).headers.get("content-security-policy")!;
    expect(csp).toContain("ws://localhost:54321");
    expect(csp).not.toContain("wss://localhost:54321");
  });

  it("treats entirely unset Supabase env vars as empty (nullish default)", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
    const { middleware } = await import("@/middleware");
    const response = await middleware(request("https://app.example.com/trainer", { host: "app.example.com" }));
    expect(genai.captured).toBeNull();
    expect(response.status).not.toBe(307);
  });

  it("leaves the Supabase origins out of the CSP when the URL is malformed", async () => {
    const middleware = await load({ NEXT_PUBLIC_SUPABASE_URL: "not a url", NEXT_PUBLIC_SUPABASE_ANON_KEY: "k" });
    // An unparseable URL is caught inside buildCsp, so no supabase origin lands in connect-src.
    const response = await middleware(request("https://app.example.com/"));
    const csp = response.headers.get("content-security-policy")!;
    expect(csp).toContain("connect-src 'self' https://challenges.cloudflare.com");
    expect(csp).not.toContain("supabase");
  });
});

describe("Supabase session refresh", () => {
  it("defaults Cache-Control to no-store, rewrites cookies httpOnly, and lets library headers win", async () => {
    const middleware = await load();
    const promise = middleware(request("https://app.example.com/"));
    // Drive the cookies callbacks the library would call.
    const cookies = genai.captured!;
    expect(cookies.getAll()).toEqual([]);
    cookies.setAll([{ name: "sb-access", value: "tok", options: { maxAge: 100 } }], {});
    const response = await promise;

    expect(response.headers.get("Cache-Control")).toBe("private, no-cache, no-store, must-revalidate, max-age=0");
    const setCookie = response.cookies.get("sb-access");
    expect(setCookie?.httpOnly).toBe(true);
    expect(setCookie?.value).toBe("tok");
  });

  it("lets a Cache-Control supplied by the library override the safe default", async () => {
    const middleware = await load();
    const promise = middleware(request("https://app.example.com/"));
    genai.captured!.setAll([{ name: "sb", value: "v", options: {} }], { "Cache-Control": "max-age=5" });
    const response = await promise;
    expect(response.headers.get("Cache-Control")).toBe("max-age=5");
  });

  it("handles a library that passes no headers object at all", async () => {
    const middleware = await load();
    const promise = middleware(request("https://app.example.com/"));
    genai.captured!.setAll([{ name: "sb", value: "v", options: {} }]);
    const response = await promise;
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache, no-store, must-revalidate, max-age=0");
  });

  it("does nothing Supabase-related when the env vars are missing", async () => {
    const middleware = await load({ NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "" });
    const response = await middleware(request("https://app.example.com/trainer"));
    expect(genai.captured).toBeNull();
    // With no session check, a protected path is NOT redirected here.
    expect(response.status).not.toBe(307);
  });
});

describe("signed-in / signed-out redirects", () => {
  it("sends a signed-out visitor on a protected path to /login?next= on the same host", async () => {
    const middleware = await load();
    genai.user = null;
    const response = await middleware(request("https://app.example.com/trainer/roster", { host: "app.example.com" }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.example.com/login?next=%2Ftrainer%2Froster");
  });

  it("carries refreshed cookies onto the redirect", async () => {
    const middleware = await load();
    genai.user = null;
    const promise = middleware(request("https://app.example.com/dashboard", { host: "app.example.com" }));
    genai.captured!.setAll([{ name: "sb-refresh", value: "r", options: {} }], {});
    const response = await promise;
    expect(response.status).toBe(307);
    expect(response.cookies.get("sb-refresh")?.value).toBe("r");
  });

  it("sends a signed-in visitor away from /login to /dashboard", async () => {
    const middleware = await load();
    genai.user = { id: "u1" };
    const response = await middleware(request("https://app.example.com/login", { host: "app.example.com" }));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://app.example.com/dashboard");
  });

  it("lets a signed-in visitor through to a protected path", async () => {
    const middleware = await load();
    genai.user = { id: "u1" };
    const response = await middleware(request("https://app.example.com/trainer", { host: "app.example.com" }));
    expect(response.status).not.toBe(307);
    expect(response.headers.get("content-security-policy")).toBeTruthy();
  });

  it("lets a signed-out visitor through to a public path", async () => {
    const middleware = await load();
    genai.user = null;
    const response = await middleware(request("https://app.example.com/", { host: "app.example.com" }));
    expect(response.status).not.toBe(307);
  });
});
