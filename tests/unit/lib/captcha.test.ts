// Covers src/lib/captcha.ts: fails closed with no secret (503), no token (400),
// Cloudflare rejection (400), network error (503), success, and remoteip only for a real IP.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cfg = vi.hoisted(() => ({ secret: undefined as string | undefined }));
vi.mock("@/lib/env.server", () => ({
  serverEnv: {
    get turnstileSecretKey() {
      return cfg.secret;
    },
  },
}));

import { verifyCaptcha } from "@/lib/captcha";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

beforeEach(() => {
  cfg.secret = "secret-key";
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

function mockFetch(result: { success?: boolean }) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(result)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The init object of the n-th fetch call (the mock is untyped, so narrow here). */
function initOf(fetchMock: ReturnType<typeof mockFetch>, n = 0): RequestInit {
  return (fetchMock.mock.calls[n] as unknown as [string, RequestInit])[1];
}

describe("verifyCaptcha", () => {
  it("refuses with 503 when no secret is configured", async () => {
    cfg.secret = undefined;
    await expect(verifyCaptcha("tok")).rejects.toMatchObject({ status: 503 });
  });

  it("refuses with 400 when no token is supplied", async () => {
    await expect(verifyCaptcha(undefined)).rejects.toMatchObject({ status: 400 });
  });

  it("refuses with 400 when Cloudflare says the token is not valid", async () => {
    mockFetch({ success: false });
    await expect(verifyCaptcha("tok")).rejects.toMatchObject({ status: 400 });
  });

  it("refuses with 503 when the verification request throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("network down");
    }));
    await expect(verifyCaptcha("tok")).rejects.toMatchObject({ status: 503 });
  });

  it("passes and sends remoteip for a real client IP", async () => {
    const fetchMock = mockFetch({ success: true });
    await expect(verifyCaptcha("tok", "203.0.113.5")).resolves.toBeUndefined();

    const body = initOf(fetchMock).body as URLSearchParams;
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe(VERIFY_URL);
    expect(body.get("secret")).toBe("secret-key");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("203.0.113.5");
  });

  it("omits remoteip when the IP is unknown or absent", async () => {
    const fetchMock = mockFetch({ success: true });
    await verifyCaptcha("tok", "unknown");
    expect((initOf(fetchMock).body as URLSearchParams).get("remoteip")).toBeNull();

    const second = mockFetch({ success: true });
    await verifyCaptcha("tok");
    expect((initOf(second).body as URLSearchParams).get("remoteip")).toBeNull();
  });
});
