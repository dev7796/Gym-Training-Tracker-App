/** Unit tests for /api/v1/me, /api/v1/roster and /api/v1/roster/:linkId. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeLink } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/roster", () => ({
  getMyTrainer: vi.fn(),
  listRoster: vi.fn(),
  respondToLink: vi.fn(),
}));
vi.mock("@/lib/services/notifications", () => ({ countUnread: vi.fn(async () => 0) }));

import { getActorFromRequest } from "@/lib/auth";
import { getMyTrainer, listRoster, respondToLink } from "@/lib/services/roster";
import { countUnread } from "@/lib/services/notifications";
import { GET as meGET } from "@/app/api/v1/me/route";
import { GET as rosterGET } from "@/app/api/v1/roster/route";
import { PATCH as linkPATCH } from "@/app/api/v1/roster/[linkId]/route";

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
});

describe("GET /api/v1/me", () => {
  it("includes the trainer link only for a trainee", async () => {
    vi.mocked(countUnread).mockResolvedValue(3);
    vi.mocked(getMyTrainer).mockResolvedValue({ link: makeLink(), trainer: makeActor().profile } as never);
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));

    const response = await call(meGET, "/api/v1/me");

    const data = (await body(response)).data;
    expect(data.unreadNotifications).toBe(3);
    expect(data.trainer).not.toBeNull();
    expect(getMyTrainer).toHaveBeenCalled();
  });

  it("gives a trainer a null trainer link", async () => {
    const response = await call(meGET, "/api/v1/me");
    const data = (await body(response)).data;
    expect(data.trainer).toBeNull();
    expect(getMyTrainer).not.toHaveBeenCalled();
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    expect((await call(meGET, "/api/v1/me")).status).toBe(401);
  });
});

describe("GET /api/v1/roster (trainer only)", () => {
  it("returns the roster for a trainer", async () => {
    vi.mocked(listRoster).mockResolvedValue([]);
    const response = await call(rosterGET, "/api/v1/roster");
    expect(response.status).toBe(200);
    expect(listRoster).toHaveBeenCalled();
  });

  it("returns 403 for a trainee", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    const response = await call(rosterGET, "/api/v1/roster");
    expect(response.status).toBe(403);
    expect(listRoster).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/v1/roster/:linkId (trainer only)", () => {
  it("uses the link id from the URL, not the body", async () => {
    vi.mocked(respondToLink).mockResolvedValue(makeLink({ status: "active" }));
    const response = await call(linkPATCH, "/api/v1/roster/x", {
      method: "PATCH",
      params: { linkId: IDS.link },
      body: { linkId: IDS.notification, decision: "active" },
    });
    expect(response.status).toBe(200);
    expect(respondToLink).toHaveBeenCalledWith(expect.anything(), { linkId: IDS.link, decision: "active" });
  });

  it("returns 400 for an invalid decision", async () => {
    const response = await call(linkPATCH, "/api/v1/roster/x", {
      method: "PATCH",
      params: { linkId: IDS.link },
      body: { decision: "nope" },
    });
    expect(response.status).toBe(400);
    expect(respondToLink).not.toHaveBeenCalled();
  });

  it("returns 403 for a trainee and 401 when signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    expect((await call(linkPATCH, "/api/v1/roster/x", { method: "PATCH", params: { linkId: IDS.link }, body: { decision: "active" } })).status).toBe(403);

    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    expect((await call(linkPATCH, "/api/v1/roster/x", { method: "PATCH", params: { linkId: IDS.link }, body: { decision: "active" } })).status).toBe(401);
    expect(respondToLink).not.toHaveBeenCalled();
  });
});
