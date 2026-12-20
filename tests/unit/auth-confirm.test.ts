// Covers src/app/auth/confirm/route.ts: token_hash verifyOtp + role-home redirect on the
// same host, the ?code= exchange, failure/unknown -> /login?error=link, an honoured safe
// ?next, and rejected open-redirect next values.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createSupabaseMock, type SupabaseMock } from "../helpers/supabase";

const supa = vi.hoisted(() => ({ mock: null as SupabaseMock | null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => supa.mock!.client) }));

import { GET } from "@/app/auth/confirm/route";

function request(query: string) {
  return new NextRequest(`https://app.example.com/auth/confirm${query}`, { headers: { host: "app.example.com" } });
}
function location(response: Response) {
  return response.headers.get("location");
}

beforeEach(() => {
  supa.mock = createSupabaseMock();
});
afterEach(() => vi.restoreAllMocks());

describe("GET /auth/confirm", () => {
  it("verifies a token_hash and redirects to the trainer home on the same host", async () => {
    supa.mock!.auth.verifyOtp.mockResolvedValue({ data: {}, error: null } as never);
    supa.mock!.auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null } as never);
    supa.mock!.queue("profiles", { data: { role: "trainer" } });

    const response = await GET(request("?token_hash=abc&type=recovery"));

    expect(supa.mock!.auth.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(location(response)).toBe("https://app.example.com/trainer");
  });

  it("exchanges a ?code= and defaults to the trainee home when there is no profile", async () => {
    supa.mock!.auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null } as never);
    supa.mock!.auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null } as never);
    supa.mock!.queue("profiles", { data: null });

    const response = await GET(request("?code=xyz"));

    expect(supa.mock!.auth.exchangeCodeForSession).toHaveBeenCalledWith("xyz");
    expect(location(response)).toBe("https://app.example.com/trainee");
  });

  it("defaults to the trainee home when the session has no user after verify", async () => {
    supa.mock!.auth.verifyOtp.mockResolvedValue({ data: {}, error: null } as never);
    supa.mock!.auth.getUser.mockResolvedValue({ data: { user: null }, error: null } as never);
    const response = await GET(request("?token_hash=abc&type=recovery"));
    expect(location(response)).toBe("https://app.example.com/trainee");
  });

  it("redirects to /login?error=link when verifyOtp fails", async () => {
    supa.mock!.auth.verifyOtp.mockResolvedValue({ data: {}, error: { message: "expired" } } as never);
    const response = await GET(request("?token_hash=abc&type=email"));
    expect(location(response)).toBe("https://app.example.com/login?error=link");
  });

  it("redirects to /login?error=link for an unknown type with no code", async () => {
    const response = await GET(request("?token_hash=abc&type=bogus"));
    expect(location(response)).toBe("https://app.example.com/login?error=link");
    expect(supa.mock!.auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("honours a safe relative ?next after a successful verify", async () => {
    supa.mock!.auth.verifyOtp.mockResolvedValue({ data: {}, error: null } as never);
    const response = await GET(request("?token_hash=abc&type=recovery&next=%2Fupdate-password"));
    expect(location(response)).toBe("https://app.example.com/update-password");
  });

  it.each(["//evil.example", "https://evil.example", "/\\evil"])(
    "ignores the hostile next value %s and uses the role home instead",
    async (next) => {
      supa.mock!.auth.verifyOtp.mockResolvedValue({ data: {}, error: null } as never);
      supa.mock!.auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null } as never);
      supa.mock!.queue("profiles", { data: { role: "trainer" } });

      const response = await GET(request(`?token_hash=abc&type=recovery&next=${encodeURIComponent(next)}`));

      expect(location(response)).toBe("https://app.example.com/trainer");
      expect(location(response)).not.toContain("evil");
    },
  );
});
