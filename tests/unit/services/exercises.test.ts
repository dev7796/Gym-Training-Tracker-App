/**
 * Unit tests for src/lib/services/exercises.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertExercisesUsable,
  createExercise,
  deleteExercise,
  listExercises,
  updateExercise,
} from "@/lib/services/exercises";
import { IDS, makeActor, makeExercise } from "../../helpers/fixtures";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const input = {
  name: "Incline Press",
  category: "chest" as const,
  targetMuscles: ["Chest"],
  formCues: ["Control the bar"],
};

describe("listExercises", () => {
  it("returns the whole library when no filter is given", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: [makeExercise()] });
    const rows = await listExercises(actor);
    expect(rows).toHaveLength(1);
    expect(actor.db.opsFor("exercises").some(([method]) => method === "eq" || method === "ilike")).toBe(false);
    expect(actor.db.opsFor("exercises")).toContainEqual(["order", ["name", { ascending: true }]]);
  });

  it("filters by category and tolerates a null result", async () => {
    const actor = makeActor();
    // nothing queued => { data: null }, exercising the ?? [] fallback
    const rows = await listExercises(actor, { category: "back" });
    expect(rows).toEqual([]);
    expect(actor.db.opsFor("exercises")).toContainEqual(["eq", ["category", "back"]]);
  });

  it("escapes LIKE wildcards in the search term", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: [] });
    await listExercises(actor, { q: "a%b_c\\d" });
    expect(actor.db.opsFor("exercises")).toContainEqual(["ilike", ["name", "%a\\%b\\_c\\\\d%"]]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { error: { code: "42501", message: "rls" } });
    await expect(listExercises(actor)).rejects.toMatchObject({ status: 403 });
  });
});

describe("assertExercisesUsable", () => {
  it("returns an empty map (no query) for an empty id list", async () => {
    const actor = makeActor();
    const found = await assertExercisesUsable(actor, []);
    expect(found.size).toBe(0);
    expect(actor.db.calls).toHaveLength(0);
  });

  it("de-duplicates ids and returns the exercises found", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: [makeExercise()] });
    const found = await assertExercisesUsable(actor, [IDS.exercise, IDS.exercise]);
    expect(found.get(IDS.exercise)?.id).toBe(IDS.exercise);
    expect(actor.db.opsFor("exercises")).toContainEqual(["in", ["id", [IDS.exercise]]]);
  });

  it("refuses when an id is not visible to the caller (400)", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: null }); // the private exercise is not returned
    await expect(assertExercisesUsable(actor, [IDS.exercise])).rejects.toMatchObject({ status: 400 });
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { error: { code: "XX000", message: "boom" } });
    await expect(assertExercisesUsable(actor, [IDS.exercise])).rejects.toMatchObject({ status: 500 });
  });
});

describe("createExercise", () => {
  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(createExercise(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("forces is_global false and created_by the caller", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: makeExercise({ is_global: false, created_by: IDS.trainer }) });
    await createExercise(actor, input);
    const inserted = actor.db.opsFor("exercises").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ is_global: false, created_by: IDS.trainer, name: "Incline Press", equipment: null, image_url: null });
  });

  it("maps a duplicate name to 409", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { error: { code: "23505", message: "dup" } });
    await expect(createExercise(actor, input)).rejects.toMatchObject({ status: 409 });
  });

  it("surfaces any other insert error", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { error: { code: "XX000", message: "boom" } });
    await expect(createExercise(actor, input)).rejects.toMatchObject({ status: 500 });
  });
});

describe("updateExercise", () => {
  it("updates only the caller's own custom exercise", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: makeExercise({ is_global: false, created_by: IDS.trainer }) });
    await updateExercise(actor, IDS.exercise, input);
    expect(actor.db.opsFor("exercises")).toContainEqual(["eq", ["created_by", IDS.trainer]]);
    expect(actor.db.opsFor("exercises")).toContainEqual(["eq", ["is_global", false]]);
  });

  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(updateExercise(actor, IDS.exercise, input)).rejects.toMatchObject({ status: 403 });
  });

  it("answers 404 when nothing was updated", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: null });
    await expect(updateExercise(actor, IDS.exercise, input)).rejects.toMatchObject({ status: 404 });
  });

  it("maps a duplicate name to 409 and surfaces other errors", async () => {
    const dup = makeActor();
    dup.db.queue("exercises", { error: { code: "23505", message: "dup" } });
    await expect(updateExercise(dup, IDS.exercise, input)).rejects.toMatchObject({ status: 409 });

    const other = makeActor();
    other.db.queue("exercises", { error: { code: "XX000", message: "boom" } });
    await expect(updateExercise(other, IDS.exercise, input)).rejects.toMatchObject({ status: 500 });
  });
});

describe("deleteExercise", () => {
  it("deletes only the caller's own custom exercise", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: [{ id: IDS.exercise }] });
    await deleteExercise(actor, IDS.exercise);
    expect(actor.db.opsFor("exercises").filter(([method]) => method === "delete")).toHaveLength(1);
    expect(actor.db.opsFor("exercises")).toContainEqual(["eq", ["created_by", IDS.trainer]]);
  });

  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(deleteExercise(actor, IDS.exercise)).rejects.toMatchObject({ status: 403 });
  });

  it("maps 23503 (still in use) to 409", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { error: { code: "23503", message: "fk" } });
    await expect(deleteExercise(actor, IDS.exercise)).rejects.toMatchObject({ status: 409 });
  });

  it("answers 404 when nothing was deleted", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { data: [] });
    await expect(deleteExercise(actor, IDS.exercise)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces any other error", async () => {
    const actor = makeActor();
    actor.db.queue("exercises", { error: { code: "XX000", message: "boom" } });
    await expect(deleteExercise(actor, IDS.exercise)).rejects.toMatchObject({ status: 500 });
  });
});
