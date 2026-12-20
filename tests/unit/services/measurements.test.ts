/**
 * Unit tests for src/lib/services/measurements.ts.
 * Pattern for every service test: fake Supabase client, queue what each
 * query returns, then assert on the result AND on the queries that were made.
 */
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { addMeasurement, deleteMeasurement, listMeasurements } from "@/lib/services/measurements";
import { IDS, makeActor, makeBadge, makeLink, makeMeasurement } from "../../helpers/fixtures";

describe("listMeasurements", () => {
  it("returns the rows oldest first for the given trainee", async () => {
    const actor = makeActor();
    actor.db.queue("measurements", { data: [makeMeasurement()] });

    const rows = await listMeasurements(actor, IDS.trainee);

    expect(rows).toHaveLength(1);
    expect(actor.db.opsFor("measurements")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
    expect(actor.db.opsFor("measurements")).toContainEqual(["order", ["measured_at", { ascending: true }]]);
  });

  it("returns an empty list when there are none", async () => {
    const actor = makeActor();
    expect(await listMeasurements(actor, IDS.trainee)).toEqual([]);
  });

  it("turns a database error into an AppError", async () => {
    const actor = makeActor();
    actor.db.queue("measurements", { error: { code: "42501", message: "rls" } });
    await expect(listMeasurements(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });
});

describe("addMeasurement", () => {
  const input = { traineeId: IDS.trainee, unitSystem: "imperial" as const, weight: 187.4, waist: 34, notes: "Good week" };

  it("refuses a trainee outright, before any query", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(addMeasurement(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("refuses a trainer who has no active link to the trainee", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(addMeasurement(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("measurements")).toBe(0);
  });

  it("converts pounds and inches to metric, saves, and reports new badges", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("badges", { data: { awarded_at: "2026-12-01T00:00:00Z" } }); // watermark before the write
    actor.db.queue("measurements", { data: makeMeasurement({ weight_kg: 85 }) });
    actor.db.queue("badges", { data: [makeBadge({ type: "weight_loss", title: "2 kg down" })] }); // new since

    const result = await addMeasurement(actor, input);

    expect(result.measurement.weight_kg).toBe(85);
    expect(result.newBadges.map((badge) => badge.title)).toEqual(["2 kg down"]);
    const inserted = actor.db.opsFor("measurements").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({
      trainee_id: IDS.trainee, weight_kg: 85, waist_cm: 86.4, chest_cm: null, body_fat_pct: null, notes: "Good week",
    });
    expect(inserted).not.toHaveProperty("measured_at"); // the database stamps "now"
    expect(actor.db.opsFor("badges")).toContainEqual(["gt", ["awarded_at", "2026-12-01T00:00:00Z"]]);
  });

  it("passes an explicit date through and handles 'no badges yet'", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("badges", { data: null }); // no badge ever: no watermark
    actor.db.queue("measurements", { data: makeMeasurement() });
    actor.db.queue("badges", { data: null });

    const result = await addMeasurement(actor, {
      traineeId: IDS.trainee, unitSystem: "metric", bodyFatPct: 24, measuredAt: "2026-12-01T12:00:00.000Z",
    });

    expect(result.newBadges).toEqual([]);
    const inserted = actor.db.opsFor("measurements").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ weight_kg: null, body_fat_pct: 24, notes: null, measured_at: "2026-12-01T12:00:00.000Z" });
    expect(actor.db.opsFor("badges").some(([method]) => method === "gt")).toBe(false);
  });

  it("rejects a weight that is out of range once converted", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    await expect(addMeasurement(actor, { traineeId: IDS.trainee, unitSystem: "metric", weight: 5 })).rejects.toThrow();
    expect(actor.db.countFor("measurements")).toBe(0);
  });

  it("surfaces a database failure on insert", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("measurements", { error: { code: "23514", message: "check" } });
    await expect(addMeasurement(actor, { traineeId: IDS.trainee, unitSystem: "metric", weight: 80 })).rejects.toBeInstanceOf(AppError);
  });
});

describe("deleteMeasurement", () => {
  it("deletes after checking whose measurement it is", async () => {
    const actor = makeActor();
    actor.db.queue("measurements", { data: { id: IDS.measurement, trainee_id: IDS.trainee } });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("measurements", {});

    await deleteMeasurement(actor, IDS.measurement);

    expect(actor.db.opsFor("measurements").filter(([method]) => method === "delete")).toHaveLength(1);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
  });

  it("answers 'not found' for a row the caller cannot see", async () => {
    const actor = makeActor();
    actor.db.queue("measurements", { data: null });
    await expect(deleteMeasurement(actor, IDS.measurement)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses when the row belongs to someone else's trainee", async () => {
    const actor = makeActor();
    actor.db.queue("measurements", { data: { id: IDS.measurement, trainee_id: IDS.trainee } });
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(deleteMeasurement(actor, IDS.measurement)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.opsFor("measurements").some(([method]) => method === "delete")).toBe(false);
  });

  it("surfaces a database failure on read and on delete", async () => {
    const actor = makeActor();
    actor.db.queue("measurements", { error: { code: "XX000", message: "boom" } });
    await expect(deleteMeasurement(actor, IDS.measurement)).rejects.toMatchObject({ status: 500 });

    const second = makeActor();
    second.db.queue("measurements", { data: { id: IDS.measurement, trainee_id: IDS.trainee } });
    second.db.queue("trainer_trainee_links", { data: makeLink() });
    second.db.queue("measurements", { error: { code: "42501", message: "rls" } });
    await expect(deleteMeasurement(second, IDS.measurement)).rejects.toMatchObject({ status: 403 });
  });
});
