/**
 * Unit tests for src/lib/services/roster.ts.
 * The authorization gates (assertTrainer, assertActiveTrainerOf,
 * assertCanReadTrainee) are the load-bearing security logic, so every write
 * is tested refused in both directions as well as allowed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { createSupabaseMock, type SupabaseMock } from "../../helpers/supabase";
import { IDS, makeActor, makeDetails, makeLink, makeProfile } from "../../helpers/fixtures";

// roster.ts reaches the public directory through createAnonClient(); point it
// at a mock we can queue, while every other function uses actor.supabase.
let anon: SupabaseMock = createSupabaseMock();
vi.mock("@/lib/supabase/server", () => ({ createAnonClient: () => anon.client }));

const roster = await import("@/lib/services/roster");

beforeEach(() => {
  anon = createSupabaseMock();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("assertActiveTrainerOf", () => {
  it("returns the link for the right trainer", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    const link = await roster.assertActiveTrainerOf(actor, IDS.trainee);
    expect(link.id).toBe(IDS.link);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["trainer_id", IDS.trainer]]);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["status", "active"]]);
  });

  it("refuses a trainee outright, before any query", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.assertActiveTrainerOf(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("refuses a trainer with no active link (403)", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(roster.assertActiveTrainerOf(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { error: { code: "XX000", message: "boom" } });
    await expect(roster.assertActiveTrainerOf(actor, IDS.trainee)).rejects.toMatchObject({ status: 500 });
  });
});

describe("assertCanReadTrainee", () => {
  it("lets a trainee read only themselves", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.assertCanReadTrainee(actor, IDS.trainee)).resolves.toBeUndefined();
    expect(actor.db.calls).toHaveLength(0);
  });

  it("refuses a trainee reading someone else (403)", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.assertCanReadTrainee(actor, IDS.otherTrainer)).rejects.toMatchObject({ status: 403 });
  });

  it("lets a trainer read an active trainee", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    await expect(roster.assertCanReadTrainee(actor, IDS.trainee)).resolves.toBeUndefined();
  });

  it("refuses a trainer with no active link", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(roster.assertCanReadTrainee(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });
});

describe("listRoster", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
  });

  it("refuses a non-trainer before any query", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.listRoster(actor)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("returns [] for an empty roster without the profile or measurement queries", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: [] });
    expect(await roster.listRoster(actor)).toEqual([]);
    expect(actor.db.countFor("profiles")).toBe(0);
    expect(actor.db.countFor("rpc:latest_measurements")).toBe(0);
  });

  it("uses the latest_measurements RPC (not a measurements query) and computes due flags", async () => {
    const actor = makeActor();
    const activeDue = makeLink({ id: "l-active-due", trainee_id: IDS.trainee, status: "active" });
    const activeFresh = makeLink({ id: "l-active-fresh", trainee_id: IDS.otherTrainer, status: "active" });
    const pendingOld = makeLink({
      id: "l-pending",
      trainee_id: "ee000000-0000-4000-8000-000000000001",
      status: "pending",
    });
    actor.db.queue("trainer_trainee_links", { data: [activeDue, activeFresh, pendingOld] });
    actor.db.queue("profiles", {
      data: [
        makeProfile({ id: IDS.trainee, role: "trainee" }),
        makeProfile({ id: IDS.otherTrainer, role: "trainee", username: "fresh" }),
        makeProfile({ id: "ee000000-0000-4000-8000-000000000001", role: "trainee", username: "pend" }),
      ],
    });
    actor.db.queueRpc("latest_measurements", {
      data: [
        { trainee_id: IDS.trainee, measured_at: "2026-12-01T12:00:00.000Z" }, // 19 days -> due
        { trainee_id: IDS.otherTrainer, measured_at: "2026-12-18T12:00:00.000Z" }, // 2 days -> not due
        { trainee_id: "ee000000-0000-4000-8000-000000000001", measured_at: "2026-01-01T12:00:00.000Z" }, // old but pending
      ],
    });

    const rows = await roster.listRoster(actor);

    expect(actor.db.countFor("measurements")).toBe(0);
    expect(actor.db.opsFor("rpc:latest_measurements")).toContainEqual([
      "rpc",
      [{ p_trainees: [IDS.trainee, IDS.otherTrainer, "ee000000-0000-4000-8000-000000000001"] }],
    ]);

    const byTrainee = Object.fromEntries(rows.map((row) => [row.link.trainee_id, row]));
    expect(byTrainee[IDS.trainee]).toMatchObject({ days_since_measurement: 19, measurement_due: true });
    expect(byTrainee[IDS.otherTrainer]).toMatchObject({ days_since_measurement: 2, measurement_due: false });
    expect(byTrainee["ee000000-0000-4000-8000-000000000001"].measurement_due).toBe(false); // pending is never due
  });

  it("counts a trainee with no measurement from responded_at, else requested_at", async () => {
    const actor = makeActor();
    const responded = makeLink({
      id: "l1",
      trainee_id: IDS.trainee,
      status: "active",
      responded_at: "2026-12-04T12:00:00.000Z", // 16 days
      requested_at: "2026-01-01T12:00:00.000Z",
    });
    const neverResponded = makeLink({
      id: "l2",
      trainee_id: IDS.otherTrainer,
      status: "active",
      responded_at: null,
      requested_at: "2026-12-18T12:00:00.000Z", // 2 days
    });
    actor.db.queue("trainer_trainee_links", { data: [responded, neverResponded] });
    actor.db.queue("profiles", {
      data: [
        makeProfile({ id: IDS.trainee, role: "trainee" }),
        makeProfile({ id: IDS.otherTrainer, role: "trainee", username: "x" }),
      ],
    });
    actor.db.queueRpc("latest_measurements", { data: [] });

    const rows = await roster.listRoster(actor);
    const byTrainee = Object.fromEntries(rows.map((row) => [row.link.trainee_id, row]));
    expect(byTrainee[IDS.trainee]).toMatchObject({ last_measured_at: null, days_since_measurement: 16, measurement_due: true });
    expect(byTrainee[IDS.otherTrainer]).toMatchObject({ days_since_measurement: 2, measurement_due: false });
  });

  it("drops links whose profile row is missing", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: [makeLink({ trainee_id: IDS.trainee, status: "active" })] });
    actor.db.queue("profiles", { data: null }); // null, not []: exercises the ?? [] fallback
    actor.db.queueRpc("latest_measurements", { data: null });
    expect(await roster.listRoster(actor)).toEqual([]);
  });

  it("surfaces an error from each of the three queries", async () => {
    const links = makeActor();
    links.db.queue("trainer_trainee_links", { error: { code: "42501", message: "rls" } });
    await expect(roster.listRoster(links)).rejects.toMatchObject({ status: 403 });

    const profiles = makeActor();
    profiles.db.queue("trainer_trainee_links", { data: [makeLink({ status: "active" })] });
    profiles.db.queue("profiles", { error: { code: "XX000", message: "boom" } });
    profiles.db.queueRpc("latest_measurements", { data: [] });
    await expect(roster.listRoster(profiles)).rejects.toMatchObject({ status: 500 });

    const rpc = makeActor();
    rpc.db.queue("trainer_trainee_links", { data: [makeLink({ status: "active" })] });
    rpc.db.queue("profiles", { data: [makeProfile({ id: IDS.trainee, role: "trainee" })] });
    rpc.db.queueRpc("latest_measurements", { error: { code: "XX000", message: "boom" } });
    await expect(roster.listRoster(rpc)).rejects.toMatchObject({ status: 500 });
  });
});

describe("respondToLink", () => {
  const input = { linkId: IDS.link, decision: "active" as const };

  it("refuses a non-trainer", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.respondToLink(actor, input)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("updates the link scoped to the owning trainer", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink({ status: "active" }) });
    const link = await roster.respondToLink(actor, input);
    expect(link.status).toBe("active");
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["update", [{ status: "active" }]]);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["trainer_id", IDS.trainer]]);
  });

  it("answers 404 when no row comes back", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(roster.respondToLink(actor, input)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { error: { code: "XX000", message: "boom" } });
    await expect(roster.respondToLink(actor, input)).rejects.toBeInstanceOf(AppError);
  });
});

describe("getTraineeForTrainer", () => {
  it("refuses a trainer with no active link", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(roster.getTraineeForTrainer(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });

  it("returns the link, profile and details", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    actor.db.queue("trainee_details", { data: makeDetails() });
    const overview = await roster.getTraineeForTrainer(actor, IDS.trainee);
    expect(overview.trainee.id).toBe(IDS.trainee);
    expect(overview.details?.trainee_id).toBe(IDS.trainee);
  });

  it("returns null details when there are none", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    actor.db.queue("trainee_details", { data: null });
    const overview = await roster.getTraineeForTrainer(actor, IDS.trainee);
    expect(overview.details).toBeNull();
  });

  it("answers 404 when the trainee profile is missing", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: null });
    actor.db.queue("trainee_details", { data: null });
    await expect(roster.getTraineeForTrainer(actor, IDS.trainee)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces an error from the profile and the details query", async () => {
    const profileErr = makeActor();
    profileErr.db.queue("trainer_trainee_links", { data: makeLink() });
    profileErr.db.queue("profiles", { error: { code: "XX000", message: "boom" } });
    profileErr.db.queue("trainee_details", { data: null });
    await expect(roster.getTraineeForTrainer(profileErr, IDS.trainee)).rejects.toMatchObject({ status: 500 });

    const detailsErr = makeActor();
    detailsErr.db.queue("trainer_trainee_links", { data: makeLink() });
    detailsErr.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    detailsErr.db.queue("trainee_details", { error: { code: "XX000", message: "boom" } });
    await expect(roster.getTraineeForTrainer(detailsErr, IDS.trainee)).rejects.toMatchObject({ status: 500 });
  });
});

describe("getTraineeDetails", () => {
  it("returns the row for the given trainee", async () => {
    const actor = makeActor();
    actor.db.queue("trainee_details", { data: makeDetails() });
    const details = await roster.getTraineeDetails(actor, IDS.trainee);
    expect(details?.trainee_id).toBe(IDS.trainee);
    expect(actor.db.opsFor("trainee_details")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
  });

  it("returns null when there is no row", async () => {
    const actor = makeActor();
    actor.db.queue("trainee_details", { data: null });
    expect(await roster.getTraineeDetails(actor, IDS.trainee)).toBeNull();
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("trainee_details", { error: { code: "42501", message: "rls" } });
    await expect(roster.getTraineeDetails(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });
});

describe("saveTraineeDetails", () => {
  const metricInput = {
    traineeId: IDS.trainee,
    unitSystem: "metric" as const,
    height: 180,
    targetWeight: 75,
    fitnessGoals: "Build muscle",
  };

  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.saveTraineeDetails(actor, metricInput)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("trainee_details")).toBe(0);
  });

  it("refuses a trainer with no active link, and never writes", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(roster.saveTraineeDetails(actor, metricInput)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("trainee_details")).toBe(0);
  });

  it("upserts converted metric values for the right trainer", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("trainee_details", { data: makeDetails({ height_cm: 180, target_weight_kg: 75 }) });

    const result = await roster.saveTraineeDetails(actor, metricInput);
    expect(result.height_cm).toBe(180);
    const upserted = actor.db.opsFor("trainee_details").find(([method]) => method === "upsert")![1][0] as Record<string, unknown>;
    expect(upserted).toMatchObject({
      trainee_id: IDS.trainee,
      height_cm: 180,
      target_weight_kg: 75,
      fitness_goals: "Build muscle",
      injury_notes: null,
      equipment_notes: null,
      updated_by: IDS.trainer,
    });
  });

  it("converts imperial values and defaults missing fields to null", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("trainee_details", { data: makeDetails() });
    await roster.saveTraineeDetails(actor, {
      traineeId: IDS.trainee,
      unitSystem: "imperial",
      height: 70, // in -> 177.8 cm
    });
    const upserted = actor.db.opsFor("trainee_details").find(([method]) => method === "upsert")![1][0] as Record<string, unknown>;
    expect(upserted).toMatchObject({ height_cm: 177.8, target_weight_kg: null, fitness_goals: null });
  });

  it("handles target weight present but height absent", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("trainee_details", { data: makeDetails() });
    await roster.saveTraineeDetails(actor, { traineeId: IDS.trainee, unitSystem: "imperial", targetWeight: 165 });
    const upserted = actor.db.opsFor("trainee_details").find(([method]) => method === "upsert")![1][0] as Record<string, unknown>;
    expect(upserted).toMatchObject({ height_cm: null, target_weight_kg: 74.84 }); // 165 lb -> kg
  });

  it("surfaces a database error on upsert", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("trainee_details", { error: { code: "23514", message: "check" } });
    await expect(roster.saveTraineeDetails(actor, metricInput)).rejects.toMatchObject({ status: 400 });
  });
});

describe("getMyTrainer", () => {
  it("returns null when the trainee has no link", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: null });
    expect(await roster.getMyTrainer(actor)).toBeNull();
    expect(actor.db.countFor("profiles")).toBe(0);
  });

  it("returns the link and the trainer's public card", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ role: "trainer" }) });
    const result = await roster.getMyTrainer(actor);
    expect(result?.link.id).toBe(IDS.link);
    expect(result?.trainer?.id).toBe(IDS.trainer);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
  });

  it("returns a null trainer card when the profile query yields nothing", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: null });
    const result = await roster.getMyTrainer(actor);
    expect(result?.trainer).toBeNull();
  });

  it("surfaces a database error on the link query", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { error: { code: "XX000", message: "boom" } });
    await expect(roster.getMyTrainer(actor)).rejects.toMatchObject({ status: 500 });
  });
});

describe("requestTrainer", () => {
  it("refuses anyone who is not a trainee", async () => {
    const actor = makeActor();
    await expect(roster.requestTrainer(actor, { trainerId: IDS.trainer })).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("resolves a code through find_trainer_by_code and inserts", async () => {
    const actor = makeActor({ role: "trainee" });
    anon.queueRpc("find_trainer_by_code", { data: [{ id: IDS.trainer, full_name: "Alex", username: "alex" }] });
    actor.db.queue("trainer_trainee_links", { data: null }); // getMyTrainer: no existing link
    actor.db.queue("trainer_trainee_links", { data: makeLink({ status: "pending" }) }); // insert

    const link = await roster.requestTrainer(actor, { code: "ALEX" });
    expect(link.status).toBe("pending");
    const inserted = actor.db.opsFor("trainer_trainee_links").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ trainer_id: IDS.trainer, trainee_id: IDS.trainee });
  });

  it("answers 404 for an unknown code", async () => {
    const actor = makeActor({ role: "trainee" });
    anon.queueRpc("find_trainer_by_code", { data: [] });
    await expect(roster.requestTrainer(actor, { code: "NOPE" })).rejects.toMatchObject({ status: 404 });
  });

  it("answers 400 when neither a trainer nor a code is given", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(roster.requestTrainer(actor, {})).rejects.toMatchObject({ status: 400 });
  });

  it("answers 409 when an active link already exists", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: makeLink({ status: "active" }) });
    actor.db.queue("profiles", { data: makeProfile({ role: "trainer" }) });
    await expect(roster.requestTrainer(actor, { trainerId: IDS.trainer })).rejects.toMatchObject({ status: 409 });
  });

  it("deletes a pending/declined link before inserting", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: makeLink({ status: "declined" }) }); // getMyTrainer link
    actor.db.queue("profiles", { data: makeProfile({ role: "trainer" }) }); // getMyTrainer card
    actor.db.queue("trainer_trainee_links", {}); // delete
    actor.db.queue("trainer_trainee_links", { data: makeLink({ status: "pending" }) }); // insert

    await roster.requestTrainer(actor, { trainerId: IDS.trainer });
    expect(actor.db.opsFor("trainer_trainee_links").filter(([method]) => method === "delete")).toHaveLength(1);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["id", IDS.link]]);
  });

  it("surfaces a database error when deleting the old link", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: makeLink({ status: "declined" }) });
    actor.db.queue("profiles", { data: makeProfile({ role: "trainer" }) });
    actor.db.queue("trainer_trainee_links", { error: { code: "XX000", message: "boom" } });
    await expect(roster.requestTrainer(actor, { trainerId: IDS.trainer })).rejects.toMatchObject({ status: 500 });
  });

  it("maps the role-check failure (23514) to 404", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: null }); // getMyTrainer: none
    actor.db.queue("trainer_trainee_links", { error: { code: "23514", message: "not a trainer" } }); // insert
    await expect(roster.requestTrainer(actor, { trainerId: IDS.trainer })).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces any other insert error through fromDbError", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { data: null });
    actor.db.queue("trainer_trainee_links", { error: { code: "23505", message: "dup" } });
    await expect(roster.requestTrainer(actor, { trainerId: IDS.trainer })).rejects.toMatchObject({ status: 409 });
  });
});

describe("cancelTrainerRequest", () => {
  it("deletes the trainee's own pending/declined links", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", {});
    await roster.cancelTrainerRequest(actor);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
    expect(actor.db.opsFor("trainer_trainee_links")).toContainEqual(["in", ["status", ["pending", "declined"]]]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor({ role: "trainee" });
    actor.db.queue("trainer_trainee_links", { error: { code: "XX000", message: "boom" } });
    await expect(roster.cancelTrainerRequest(actor)).rejects.toMatchObject({ status: 500 });
  });
});

describe("public directory", () => {
  it("searchTrainers returns the RPC rows", async () => {
    anon.queueRpc("search_trainers", { data: [{ id: IDS.trainer, full_name: "Alex", username: "alex" }] });
    const rows = await roster.searchTrainers("al");
    expect(rows).toHaveLength(1);
    expect(anon.opsFor("rpc:search_trainers")).toContainEqual(["rpc", [{ p_query: "al", p_limit: 20 }]]);
  });

  it("searchTrainers returns [] when the RPC yields nothing", async () => {
    anon.queueRpc("search_trainers", { data: null });
    expect(await roster.searchTrainers("al")).toEqual([]);
  });

  it("searchTrainers surfaces a database error", async () => {
    anon.queueRpc("search_trainers", { error: { code: "XX000", message: "boom" } });
    await expect(roster.searchTrainers("al")).rejects.toMatchObject({ status: 500 });
  });

  it("findTrainerByCode returns the first row, or null", async () => {
    anon.queueRpc("find_trainer_by_code", { data: [{ id: IDS.trainer, full_name: "Alex", username: "alex" }] });
    expect(await roster.findTrainerByCode("ALEX")).toMatchObject({ id: IDS.trainer });

    anon.queueRpc("find_trainer_by_code", { data: [] });
    expect(await roster.findTrainerByCode("NOPE")).toBeNull();
  });

  it("findTrainerByCode surfaces a database error", async () => {
    anon.queueRpc("find_trainer_by_code", { error: { code: "XX000", message: "boom" } });
    await expect(roster.findTrainerByCode("x")).rejects.toMatchObject({ status: 500 });
  });

  it("isUsernameAvailable reflects the RPC boolean", async () => {
    anon.queueRpc("username_available", { data: true });
    expect(await roster.isUsernameAvailable("ana")).toBe(true);

    anon.queueRpc("username_available", { data: false });
    expect(await roster.isUsernameAvailable("ana")).toBe(false);
  });

  it("isUsernameAvailable surfaces a database error", async () => {
    anon.queueRpc("username_available", { error: { code: "XX000", message: "boom" } });
    await expect(roster.isUsernameAvailable("ana")).rejects.toMatchObject({ status: 500 });
  });
});
