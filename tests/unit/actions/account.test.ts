/** Unit tests for src/actions/account.ts (notifications + own-profile update). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeNotification, makeProfile } from "../../helpers/fixtures";

vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth")>()),
  requireActor: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/notifications", () => ({
  listNotifications: vi.fn(),
  markRead: vi.fn(),
  deleteNotification: vi.fn(),
}));

import { requireActor } from "@/lib/auth";
import * as notifications from "@/lib/services/notifications";
import {
  deleteNotificationAction,
  listNotificationsAction,
  markNotificationsReadAction,
  updateProfileAction,
} from "@/actions/account";

beforeEach(() => {
  vi.mocked(requireActor).mockResolvedValue(makeActor());
});

describe("listNotificationsAction", () => {
  it("returns the service result (limited to 30)", async () => {
    const items = [makeNotification()];
    vi.mocked(notifications.listNotifications).mockResolvedValue(items);

    const result = await listNotificationsAction();

    expect(result).toEqual({ ok: true, data: items });
    expect(notifications.listNotifications).toHaveBeenCalledWith(expect.anything(), { limit: 30 });
  });

  it("surfaces a service error", async () => {
    vi.mocked(notifications.listNotifications).mockRejectedValue(new AppError(500, "Something went wrong. Please try again."));
    const result = await listNotificationsAction();
    expect(result).toEqual({ ok: false, error: "Something went wrong. Please try again.", fieldErrors: undefined });
  });
});

describe("markNotificationsReadAction", () => {
  it("marks one when an id is given", async () => {
    vi.mocked(notifications.markRead).mockResolvedValue(undefined);
    const result = await markNotificationsReadAction({ notificationId: IDS.notification });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(notifications.markRead).toHaveBeenCalledWith(expect.anything(), IDS.notification);
  });

  it("marks all when input is null (the `input ?? {}` branch)", async () => {
    vi.mocked(notifications.markRead).mockResolvedValue(undefined);
    const result = await markNotificationsReadAction(null);
    expect(result).toEqual({ ok: true, data: undefined });
    expect(notifications.markRead).toHaveBeenCalledWith(expect.anything(), undefined);
  });

  it("rejects a non-uuid id", async () => {
    const result = await markNotificationsReadAction({ notificationId: "x" });
    expect(result.ok).toBe(false);
    expect(notifications.markRead).not.toHaveBeenCalled();
  });
});

describe("deleteNotificationAction", () => {
  it("passes the id", async () => {
    vi.mocked(notifications.deleteNotification).mockResolvedValue(undefined);
    const result = await deleteNotificationAction({ notificationId: IDS.notification });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(notifications.deleteNotification).toHaveBeenCalledWith(expect.anything(), IDS.notification);
  });

  it("rejects a missing id", async () => {
    const result = await deleteNotificationAction({});
    expect(result.ok).toBe(false);
    expect(notifications.deleteNotification).not.toHaveBeenCalled();
  });
});

describe("updateProfileAction", () => {
  it("updates only the caller's own row with the allowed columns (all optionals set)", async () => {
    const actor = makeActor();
    const updated = makeProfile({ full_name: "New Name", is_public: false, unit_system: "imperial" });
    actor.db.queue("profiles", { data: updated });
    vi.mocked(requireActor).mockResolvedValue(actor);

    const result = await updateProfileAction({
      fullName: "New Name",
      bio: "Lifting since 2010",
      specialties: "Powerlifting",
      isPublic: false,
      unitSystem: "imperial",
    });

    expect(result).toEqual({ ok: true, data: updated });
    const updateOp = actor.db.opsFor("profiles").find(([m]) => m === "update")![1][0] as Record<string, unknown>;
    expect(updateOp).toEqual({
      full_name: "New Name",
      bio: "Lifting since 2010",
      specialties: "Powerlifting",
      is_public: false,
      unit_system: "imperial",
    });
    // own row only
    expect(actor.db.opsFor("profiles")).toContainEqual(["eq", ["id", actor.userId]]);
    // role and username are never writable
    expect(updateOp).not.toHaveProperty("role");
    expect(updateOp).not.toHaveProperty("username");
  });

  it("omits is_public and unit_system when not provided, and nulls empty bio/specialties", async () => {
    const actor = makeActor();
    actor.db.queue("profiles", { data: makeProfile() });
    vi.mocked(requireActor).mockResolvedValue(actor);

    const result = await updateProfileAction({ fullName: "Only Name" });

    expect(result.ok).toBe(true);
    const updateOp = actor.db.opsFor("profiles").find(([m]) => m === "update")![1][0] as Record<string, unknown>;
    expect(updateOp).toEqual({ full_name: "Only Name", bio: null, specialties: null });
    expect(updateOp).not.toHaveProperty("is_public");
    expect(updateOp).not.toHaveProperty("unit_system");
  });

  it("rejects an empty name with fieldErrors, no query", async () => {
    const actor = makeActor();
    vi.mocked(requireActor).mockResolvedValue(actor);
    const result = await updateProfileAction({ fullName: "" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("fullName");
    expect(actor.db.countFor("profiles")).toBe(0);
  });

  it("maps a database error through fromDbError", async () => {
    const actor = makeActor();
    actor.db.queue("profiles", { error: { code: "42501", message: "rls" } });
    vi.mocked(requireActor).mockResolvedValue(actor);

    const result = await updateProfileAction({ fullName: "New Name" });

    expect(result).toEqual({ ok: false, error: "You are not allowed to do that.", fieldErrors: undefined });
  });
});
