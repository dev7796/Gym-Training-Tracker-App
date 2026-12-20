// Covers src/lib/http.ts: strict-CORS origin check + CSRF guard, auth/role/rate-limit
// pipeline, JSON success/error shaping, readJson size+parse guards, and preflight.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ appUrl: "https://app.example.test", allowed: [] as string[] }));
vi.mock("@/lib/env", () => ({ publicEnv: { appUrl: env.appUrl } }));
vi.mock("@/lib/env.server", () => ({
  serverEnv: {
    get allowedOrigins() {
      return env.allowed;
    },
  },
}));
vi.mock("@/lib/auth", () => ({ getActorFromRequest: vi.fn(), assertTrainer: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(), clientIp: vi.fn(() => "203.0.113.9") }));

import { assertTrainer, getActorFromRequest } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { forbidden } from "@/lib/errors";
import { apiRoute, preflight, publicApiRoute, readJson } from "@/lib/http";

const getActor = vi.mocked(getActorFromRequest);
const assertTrainerMock = vi.mocked(assertTrainer);
const enforce = vi.mocked(enforceRateLimit);

const API = "https://api.example.test/api/v1/thing";
const noParams = { params: Promise.resolve({}) };
const actor = () => ({ userId: "user-1", profile: { role: "trainer" } }) as never;

beforeEach(() => {
  env.allowed = [];
  getActor.mockResolvedValue(null);
  assertTrainerMock.mockReset();
  enforce.mockReset();
  enforce.mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("CORS and origin check", () => {
  it("echoes Allow-Origin for an allowed cross-origin caller equal to NEXT_PUBLIC_APP_URL", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ ok: 1 }));
    const response = await route(new Request(API, { headers: { origin: env.appUrl } }), noParams);

    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(env.appUrl);
    expect(response.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(response.headers.get("Vary")).toBe("Origin");
    expect(await response.json()).toEqual({ data: { ok: 1 } });
  });

  it("echoes Allow-Origin for an origin in ALLOWED_ORIGINS", async () => {
    env.allowed = ["https://native.shell.test"];
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => null);
    const response = await route(new Request(API, { headers: { origin: "https://native.shell.test" } }), noParams);

    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://native.shell.test");
  });

  it("sends no CORS headers on a same-origin request", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ ok: true }));
    const response = await route(new Request(API, { headers: { origin: "https://api.example.test" } }), noParams);

    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("refuses an unknown origin with 403 and no CORS headers", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ ok: true }));
    const response = await route(new Request(API, { headers: { origin: "https://evil.test" } }), noParams);

    expect(response.status).toBe(403);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(await response.json()).toEqual({ error: { message: "This origin is not allowed.", fieldErrors: undefined } });
  });

  it("refuses a cookie write that carries no Origin header", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ ok: true }));
    const response = await route(new Request(API, { method: "POST" }), noParams);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { message: "Missing Origin header." } });
  });

  it("allows a Bearer write with no Origin header", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ saved: true }));
    const response = await route(
      new Request(API, { method: "POST", headers: { authorization: "Bearer abc.def" } }),
      noParams,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { saved: true } });
  });
});

describe("auth, role and rate limiting", () => {
  it("returns 401 when a user route has no actor", async () => {
    const route = apiRoute(async () => ({ ok: true }));
    const response = await route(new Request(API, { headers: { origin: "https://api.example.test" } }), noParams);
    expect(response.status).toBe(401);
  });

  it("runs assertTrainer for a trainer-only route", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ ok: true }), { auth: "trainer" });
    await route(new Request(API, { headers: { origin: "https://api.example.test" } }), noParams);
    expect(assertTrainerMock).toHaveBeenCalledOnce();
  });

  it("returns the status of a role refusal thrown by assertTrainer", async () => {
    getActor.mockResolvedValue(actor());
    assertTrainerMock.mockImplementation(() => {
      throw forbidden("Only trainers can do that.");
    });
    const route = apiRoute(async () => ({ ok: true }), { auth: "trainer" });
    const response = await route(new Request(API, { headers: { origin: "https://api.example.test" } }), noParams);
    expect(response.status).toBe(403);
  });

  it("lets a public route run for a visitor and passes params and ip", async () => {
    const seen: unknown[] = [];
    const route = publicApiRoute<{ id: string }, unknown>(async ({ actor, params, ip }) => {
      seen.push(actor, params, ip);
      return { visited: true };
    });
    const response = await route(new Request(API), { params: Promise.resolve({ id: "x" }) });

    expect(response.status).toBe(200);
    expect(seen).toEqual([null, { id: "x" }, "203.0.113.9"]);
  });

  it("enforces the optional named limit by actor id, and the write limit on mutations", async () => {
    getActor.mockResolvedValue(actor());
    const route = apiRoute(async () => ({ ok: true }), { limit: "ai" });
    await route(
      new Request(API, { method: "POST", headers: { origin: "https://api.example.test" } }),
      noParams,
    );
    expect(enforce).toHaveBeenCalledWith("ai", "user-1");
    expect(enforce).toHaveBeenCalledWith("mutation", "user-1");
  });

  it("keys the optional limit by ip when the caller is an anonymous public route", async () => {
    const route = publicApiRoute(async () => ({ ok: true }), { limit: "directory" });
    await route(new Request(API, { headers: { origin: "https://api.example.test" } }), noParams);
    expect(enforce).toHaveBeenCalledWith("directory", "203.0.113.9");
  });

  it("surfaces a thrown AppError as its JSON status and message with fieldErrors", async () => {
    getActor.mockResolvedValue(actor());
    enforce.mockImplementationOnce(async () => {
      const { AppError } = await import("@/lib/errors");
      throw new AppError(429, "Too many requests.", { _form: ["slow down"] });
    });
    const route = apiRoute(async () => ({ ok: true }), { limit: "ai" });
    const response = await route(new Request(API, { headers: { origin: "https://api.example.test" } }), noParams);

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: { message: "Too many requests.", fieldErrors: { _form: ["slow down"] } },
    });
  });
});

describe("readJson", () => {
  it("parses a JSON body", async () => {
    expect(await readJson(new Request(API, { method: "POST", body: '{"a":1}' }))).toEqual({ a: 1 });
  });

  it("returns {} for an empty body", async () => {
    expect(await readJson(new Request(API, { method: "POST", body: "   " }))).toEqual({});
  });

  it("rejects a body whose Content-Length is over the cap", async () => {
    await expect(
      readJson(new Request(API, { method: "POST", body: "{}", headers: { "content-length": "200000" } })),
    ).rejects.toMatchObject({ status: 400, message: "The request is too large." });
  });

  it("rejects a body whose text length is over the cap", async () => {
    const big = `{"x":"${"a".repeat(100_001)}"}`;
    await expect(readJson(new Request(API, { method: "POST", body: big }))).rejects.toMatchObject({
      status: 400,
      message: "The request is too large.",
    });
  });

  it("rejects invalid JSON", async () => {
    await expect(readJson(new Request(API, { method: "POST", body: "{not json" }))).rejects.toMatchObject({
      status: 400,
      message: "The request body is not valid JSON.",
    });
  });
});

describe("preflight", () => {
  it("returns 204 with CORS headers for an allowed origin", () => {
    const response = preflight(new Request(API, { method: "OPTIONS", headers: { origin: env.appUrl } }));
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("OPTIONS");
  });

  it("returns 403 for a disallowed origin", () => {
    const response = preflight(new Request(API, { method: "OPTIONS", headers: { origin: "https://evil.test" } }));
    expect(response.status).toBe(403);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
