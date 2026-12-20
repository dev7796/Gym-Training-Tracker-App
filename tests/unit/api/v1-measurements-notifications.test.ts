/** Unit tests for /api/v1/measurements/:id and the /api/v1/notifications routes. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeNotification } from "../../helpers/fixtures";
import { body, call } from "./_helpers";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  getActorFromRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/services/measurements", () => ({ deleteMeasurement: vi.fn() }));
vi.mock("@/lib/services/notifications", () => ({
  listNotifications: vi.fn(),
  countUnread: vi.fn(async () => 0),
  markRead: vi.fn(),
  deleteNotification: vi.fn(),
}));

import { getActorFromRequest } from "@/lib/auth";
import { deleteMeasurement } from "@/lib/services/measurements";
import { countUnread, deleteNotification, listNotifications, markRead } from "@/lib/services/notifications";
import { DELETE as measDELETE } from "@/app/api/v1/measurements/[id]/route";
import { GET as notifGET, PATCH as notifPATCH } from "@/app/api/v1/notifications/route";
import { DELETE as notifItemDELETE, PATCH as notifItemPATCH } from "@/app/api/v1/notifications/[id]/route";

beforeEach(() => {
  vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
});

describe("DELETE /api/v1/measurements/:id (trainer only)", () => {
  it("deletes by the URL id", async () => {
    vi.mocked(deleteMeasurement).mockResolvedValue(undefined);
    const response = await call(measDELETE, "/api/v1/measurements/x", { method: "DELETE", params: { id: IDS.measurement } });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: null });
    expect(deleteMeasurement).toHaveBeenCalledWith(expect.anything(), IDS.measurement);
  });

  it("returns 403 for a trainee and 400 for a bad id", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor({ role: "trainee" }));
    expect((await call(measDELETE, "/api/v1/measurements/x", { method: "DELETE", params: { id: IDS.measurement } })).status).toBe(403);
    vi.mocked(getActorFromRequest).mockResolvedValue(makeActor());
    expect((await call(measDELETE, "/api/v1/measurements/x", { method: "DELETE", params: { id: "nope" } })).status).toBe(400);
    expect(deleteMeasurement).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/notifications", () => {
  it("lists with the unread flag when ?unread=1", async () => {
    vi.mocked(listNotifications).mockResolvedValue([makeNotification()]);
    vi.mocked(countUnread).mockResolvedValue(1);
    const response = await call(notifGET, "/api/v1/notifications", { query: "?unread=1" });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: { items: [makeNotification()], unread: 1 } });
    expect(listNotifications).toHaveBeenCalledWith(expect.anything(), { unreadOnly: true });
  });

  it("lists everything without the flag", async () => {
    vi.mocked(listNotifications).mockResolvedValue([]);
    await call(notifGET, "/api/v1/notifications");
    expect(listNotifications).toHaveBeenCalledWith(expect.anything(), { unreadOnly: false });
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getActorFromRequest).mockResolvedValue(null);
    expect((await call(notifGET, "/api/v1/notifications")).status).toBe(401);
  });
});

describe("PATCH /api/v1/notifications (mark all read)", () => {
  it("marks everything read and reports zero unread", async () => {
    vi.mocked(markRead).mockResolvedValue(undefined);
    const response = await call(notifPATCH, "/api/v1/notifications", { method: "PATCH" });
    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: { unread: 0 } });
    expect(markRead).toHaveBeenCalledWith(expect.anything());
  });
});

describe("/api/v1/notifications/:id", () => {
  it("PATCH marks one read by the URL id", async () => {
    vi.mocked(markRead).mockResolvedValue(undefined);
    const response = await call(notifItemPATCH, "/api/v1/notifications/x", { method: "PATCH", params: { id: IDS.notification } });
    expect(response.status).toBe(200);
    expect(markRead).toHaveBeenCalledWith(expect.anything(), IDS.notification);
  });

  it("DELETE dismisses one by the URL id", async () => {
    vi.mocked(deleteNotification).mockResolvedValue(undefined);
    const response = await call(notifItemDELETE, "/api/v1/notifications/x", { method: "DELETE", params: { id: IDS.notification } });
    expect(response.status).toBe(200);
    expect(deleteNotification).toHaveBeenCalledWith(expect.anything(), IDS.notification);
  });

  it("PATCH returns 400 for a non-uuid id", async () => {
    const response = await call(notifItemPATCH, "/api/v1/notifications/x", { method: "PATCH", params: { id: "nope" } });
    expect(response.status).toBe(400);
    expect(markRead).not.toHaveBeenCalled();
  });
});
