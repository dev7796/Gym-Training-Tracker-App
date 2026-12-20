/**
 * Unit tests for src/lib/services/badges.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { badgeWatermark, badgesSince, listBadges } from "@/lib/services/badges";
import { IDS, makeActor, makeBadge } from "../../helpers/fixtures";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("listBadges", () => {
  it("returns the trainee's badges newest first, default limit 100", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { data: [makeBadge()] });
    const rows = await listBadges(actor, IDS.trainee);
    expect(rows).toHaveLength(1);
    expect(actor.db.opsFor("badges")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
    expect(actor.db.opsFor("badges")).toContainEqual(["order", ["awarded_at", { ascending: false }]]);
    expect(actor.db.opsFor("badges")).toContainEqual(["limit", [100]]);
  });

  it("honours a custom limit and returns [] when empty", async () => {
    const actor = makeActor();
    expect(await listBadges(actor, IDS.trainee, 5)).toEqual([]);
    expect(actor.db.opsFor("badges")).toContainEqual(["limit", [5]]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { error: { code: "42501", message: "rls" } });
    await expect(listBadges(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });
});

describe("badgeWatermark", () => {
  it("returns the newest badge timestamp", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { data: { awarded_at: "2026-12-01T00:00:00Z" } });
    expect(await badgeWatermark(actor, IDS.trainee)).toBe("2026-12-01T00:00:00Z");
    expect(actor.db.opsFor("badges")).toContainEqual(["limit", [1]]);
  });

  it("returns null when there is no badge", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { data: null });
    expect(await badgeWatermark(actor, IDS.trainee)).toBeNull();
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { error: { code: "XX000", message: "boom" } });
    await expect(badgeWatermark(actor, IDS.trainee)).rejects.toMatchObject({ status: 500 });
  });
});

describe("badgesSince", () => {
  it("filters on the watermark when one is given", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { data: [makeBadge()] });
    const rows = await badgesSince(actor, IDS.trainee, "2026-12-01T00:00:00Z");
    expect(rows).toHaveLength(1);
    expect(actor.db.opsFor("badges")).toContainEqual(["gt", ["awarded_at", "2026-12-01T00:00:00Z"]]);
    expect(actor.db.opsFor("badges")).toContainEqual(["order", ["awarded_at", { ascending: true }]]);
  });

  it("omits the filter when there is no watermark and tolerates a null result", async () => {
    const actor = makeActor();
    // nothing queued => { data: null }, exercising the ?? [] fallback
    expect(await badgesSince(actor, IDS.trainee, null)).toEqual([]);
    expect(actor.db.opsFor("badges").some(([method]) => method === "gt")).toBe(false);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("badges", { error: { code: "42501", message: "rls" } });
    await expect(badgesSince(actor, IDS.trainee, null)).rejects.toMatchObject({ status: 403 });
  });
});
