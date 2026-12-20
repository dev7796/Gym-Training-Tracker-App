/**
 * Unit tests for src/lib/services/notifications.ts.
 * Every query must be scoped to the caller's own user id.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  countUnread,
  deleteNotification,
  listNotifications,
  markRead,
} from "@/lib/services/notifications";
import { IDS, makeActor, makeNotification } from "../../helpers/fixtures";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listNotifications", () => {
  it("scopes to the caller and defaults the limit to 50", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { data: [makeNotification()] });
    const rows = await listNotifications(actor);
    expect(rows).toHaveLength(1);
    expect(actor.db.opsFor("notifications")).toContainEqual(["eq", ["user_id", IDS.trainer]]);
    expect(actor.db.opsFor("notifications")).toContainEqual(["limit", [50]]);
    expect(actor.db.opsFor("notifications").some(([method]) => method === "is")).toBe(false);
  });

  it("caps the limit at 100 and tolerates a null result", async () => {
    const actor = makeActor();
    // nothing queued => { data: null }, exercising the ?? [] fallback
    expect(await listNotifications(actor, { limit: 500 })).toEqual([]);
    expect(actor.db.opsFor("notifications")).toContainEqual(["limit", [100]]);
  });

  it("filters to unread when asked", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { data: [] });
    await listNotifications(actor, { unreadOnly: true });
    expect(actor.db.opsFor("notifications")).toContainEqual(["is", ["read_at", null]]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { error: { code: "42501", message: "rls" } });
    await expect(listNotifications(actor)).rejects.toMatchObject({ status: 403 });
  });
});

describe("countUnread", () => {
  it("returns the scoped unread count", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { count: 3 });
    expect(await countUnread(actor)).toBe(3);
    expect(actor.db.opsFor("notifications")).toContainEqual(["eq", ["user_id", IDS.trainer]]);
    expect(actor.db.opsFor("notifications")).toContainEqual(["is", ["read_at", null]]);
  });

  it("treats a null count as 0", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { count: null });
    expect(await countUnread(actor)).toBe(0);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { error: { code: "XX000", message: "boom" } });
    await expect(countUnread(actor)).rejects.toMatchObject({ status: 500 });
  });
});

describe("markRead", () => {
  it("marks one notification read when an id is given", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", {});
    await markRead(actor, IDS.notification);
    expect(actor.db.opsFor("notifications")).toContainEqual(["eq", ["user_id", IDS.trainer]]);
    expect(actor.db.opsFor("notifications")).toContainEqual(["eq", ["id", IDS.notification]]);
  });

  it("marks all unread notifications read when no id is given", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", {});
    await markRead(actor);
    expect(actor.db.opsFor("notifications")).toContainEqual(["is", ["read_at", null]]);
    expect(actor.db.opsFor("notifications").some(([method, args]) => method === "eq" && (args as unknown[])[0] === "id")).toBe(false);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { error: { code: "XX000", message: "boom" } });
    await expect(markRead(actor)).rejects.toMatchObject({ status: 500 });
  });
});

describe("deleteNotification", () => {
  it("deletes one notification scoped to the caller", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", {});
    await deleteNotification(actor, IDS.notification);
    expect(actor.db.opsFor("notifications").filter(([method]) => method === "delete")).toHaveLength(1);
    expect(actor.db.opsFor("notifications")).toContainEqual(["eq", ["id", IDS.notification]]);
    expect(actor.db.opsFor("notifications")).toContainEqual(["eq", ["user_id", IDS.trainer]]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("notifications", { error: { code: "42501", message: "rls" } });
    await expect(deleteNotification(actor, IDS.notification)).rejects.toMatchObject({ status: 403 });
  });
});
