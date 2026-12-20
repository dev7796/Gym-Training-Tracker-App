// Covers src/lib/auth.ts: cookie vs Bearer actor loading, missing-profile null,
// requireActor 401, assertTrainer 403, requirePageRole redirects, homeFor.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseMock } from "../../helpers/supabase";
import { IDS, makeProfile } from "../../helpers/fixtures";

const supa = vi.hoisted(() => ({ cookie: null as unknown, bearer: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supa.cookie),
  createBearerClient: vi.fn(() => supa.bearer),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  }),
}));
// react.cache is an identity wrapper for our purposes.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

import { createBearerClient, createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import {
  assertTrainer,
  getActor,
  getActorFromRequest,
  homeFor,
  requireActor,
  requirePageRole,
  requireTrainerActor,
} from "@/lib/auth";

const createClientMock = vi.mocked(createClient);
const createBearerMock = vi.mocked(createBearerClient);
const redirectMock = vi.mocked(redirect);

function cookieClient(user: { id: string; email?: string | null } | null, profile: unknown = undefined) {
  const mock = createSupabaseMock();
  mock.auth.getUser.mockResolvedValue({ data: { user }, error: user ? null : { message: "no" } } as never);
  if (profile !== undefined) mock.queue("profiles", { data: profile });
  supa.cookie = mock.client;
  return mock;
}

beforeEach(() => {
  supa.cookie = null;
  supa.bearer = null;
  createClientMock.mockClear();
  createBearerMock.mockClear();
  redirectMock.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("getActor (cookie session)", () => {
  it("returns an actor built from the verified user and their profile", async () => {
    const mock = cookieClient({ id: IDS.trainer, email: "coach@x.test" }, makeProfile({ role: "trainer" }));
    const actor = await getActor();

    expect(actor).toMatchObject({ userId: IDS.trainer, email: "coach@x.test" });
    expect(actor?.profile.role).toBe("trainer");
    expect(mock.opsFor("profiles")).toContainEqual(["eq", ["id", IDS.trainer]]);
  });

  it("returns null when the session is not valid", async () => {
    cookieClient(null);
    expect(await getActor()).toBeNull();
  });

  it("returns null when the user has no profile row", async () => {
    cookieClient({ id: IDS.trainer, email: null }, null);
    const actor = await getActor();
    expect(actor).toBeNull();
  });

  it("defaults a missing email to null", async () => {
    cookieClient({ id: IDS.trainer }, makeProfile());
    expect((await getActor())?.email).toBeNull();
  });
});

describe("getActorFromRequest (Bearer token)", () => {
  it("verifies a Bearer token against its own client", async () => {
    const mock = createSupabaseMock();
    mock.auth.getUser.mockResolvedValue({ data: { user: { id: IDS.trainee, email: "t@x.test" } }, error: null } as never);
    mock.queue("profiles", { data: makeProfile({ role: "trainee" }) });
    supa.bearer = mock.client;

    const actor = await getActorFromRequest(new Request("https://x.test", { headers: { authorization: "Bearer tok-123" } }));

    expect(createBearerMock).toHaveBeenCalledWith("tok-123");
    expect(mock.auth.getUser).toHaveBeenCalledWith("tok-123");
    expect(actor?.userId).toBe(IDS.trainee);
  });

  it("returns null for an empty Bearer value without touching Supabase", async () => {
    // A Headers object trims trailing space, so forge the header to reach the empty-token branch.
    const request = { headers: { get: () => "Bearer   " } } as unknown as Request;
    const actor = await getActorFromRequest(request);
    expect(actor).toBeNull();
    expect(createBearerMock).not.toHaveBeenCalled();
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("falls back to the cookie session when there is no Bearer header", async () => {
    cookieClient({ id: IDS.trainer, email: "c@x.test" }, makeProfile());
    const actor = await getActorFromRequest(new Request("https://x.test"));
    expect(createClientMock).toHaveBeenCalled();
    expect(actor?.userId).toBe(IDS.trainer);
  });
});

describe("requireActor / assertTrainer / requireTrainerActor", () => {
  it("requireActor throws 401 when signed out", async () => {
    cookieClient(null);
    await expect(requireActor()).rejects.toMatchObject({ status: 401 });
  });

  it("requireActor returns the actor when signed in", async () => {
    cookieClient({ id: IDS.trainer, email: "c@x.test" }, makeProfile());
    expect((await requireActor()).userId).toBe(IDS.trainer);
  });

  it("assertTrainer throws 403 for a trainee and passes for a trainer", () => {
    const trainer = { profile: makeProfile({ role: "trainer" }) } as never;
    const trainee = { profile: makeProfile({ role: "trainee" }) } as never;
    expect(() => assertTrainer(trainer)).not.toThrow();
    expect(() => assertTrainer(trainee)).toThrow(expect.objectContaining({ status: 403 }));
  });

  it("requireTrainerActor returns a trainer and refuses a trainee", async () => {
    cookieClient({ id: IDS.trainer, email: "c@x.test" }, makeProfile({ role: "trainer" }));
    expect((await requireTrainerActor()).profile.role).toBe("trainer");

    cookieClient({ id: IDS.trainee, email: "t@x.test" }, makeProfile({ role: "trainee" }));
    await expect(requireTrainerActor()).rejects.toMatchObject({ status: 403 });
  });
});

describe("homeFor and requirePageRole", () => {
  it("maps each role to its home", () => {
    expect(homeFor("trainer")).toBe("/trainer");
    expect(homeFor("trainee")).toBe("/trainee");
  });

  it("redirects a signed-out visitor to /login", async () => {
    cookieClient(null);
    await expect(requirePageRole("trainer")).rejects.toThrow();
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });

  it("redirects the wrong role to their own home", async () => {
    cookieClient({ id: IDS.trainee, email: "t@x.test" }, makeProfile({ role: "trainee" }));
    await expect(requirePageRole("trainer")).rejects.toThrow();
    expect(redirectMock).toHaveBeenCalledWith("/trainee");
  });

  it("returns the actor when the role matches, or when no role is required", async () => {
    cookieClient({ id: IDS.trainer, email: "c@x.test" }, makeProfile({ role: "trainer" }));
    expect((await requirePageRole("trainer")).profile.role).toBe("trainer");
    expect(redirectMock).not.toHaveBeenCalled();

    cookieClient({ id: IDS.trainee, email: "t@x.test" }, makeProfile({ role: "trainee" }));
    expect((await requirePageRole()).userId).toBe(IDS.trainee);
  });
});
