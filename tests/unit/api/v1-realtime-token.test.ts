/** Unit tests for src/app/api/v1/realtime-token/route.ts. */
import { describe, expect, it, vi } from "vitest";
import { makeActor } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));

import { getActorFromRequest } from "@/lib/auth";
import { GET } from "@/app/api/v1/realtime-token/route";

describe("GET /api/v1/realtime-token", () => {
  it("returns the access token and expiry for a live session", async () => {
    const actor = makeActor();
    actor.db.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "access-123", expires_at: 1_800_000_000 } },
      error: null,
    });
    vi.mocked(getActorFromRequest).mockResolvedValue(actor);

    const response = await call(GET, "/api/v1/realtime-token");

    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({
      data: { accessToken: "access-123", expiresAt: 1_800_000_000, userId: actor.userId },
    });
  });

  it("defaults expiresAt to null when the session has no expiry", async () => {
    const actor = makeActor();
    actor.db.auth.getSession.mockResolvedValue({ data: { session: { access_token: "access-123" } }, error: null });
    vi.mocked(getActorFromRequest).mockResolvedValue(actor);

    const response = await call(GET, "/api/v1/realtime-token");

    expect((await body(response)).data.expiresAt).toBeNull();
  });

  it("returns 401 when there is no session on the client", async () => {
    const actor = makeActor();
    actor.db.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    vi.mocked(getActorFromRequest).mockResolvedValue(actor);

    const response = await call(GET, "/api/v1/realtime-token");

    expect(response.status).toBe(401);
  });

  it("returns 401 when signed out entirely", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    const response = await call(GET, "/api/v1/realtime-token");
    expect(response.status).toBe(401);
  });
});
