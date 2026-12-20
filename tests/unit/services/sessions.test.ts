/**
 * Unit tests for src/lib/services/sessions.ts.
 * Sessions are loaded by id AND the caller's trainer id, then the roster
 * link is re-checked, so ownership is tested in both directions.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  completeSession,
  deleteLog,
  getExerciseHistory,
  getSessionView,
  listSessions,
  logSet,
  startSession,
} from "@/lib/services/sessions";
import {
  IDS,
  makeActor,
  makeBadge,
  makeExercise,
  makeLink,
  makeLog,
  makeProfile,
  makeSession,
  makeWorkoutExercise,
} from "../../helpers/fixtures";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const OTHER_EXERCISE = "ff000000-0000-4000-8000-000000000001";

describe("startSession", () => {
  it("refuses a trainer with no active link, before any write", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: null });
    await expect(startSession(actor, { traineeId: IDS.trainee })).rejects.toMatchObject({ status: 403 });
    expect(actor.db.countFor("workout_sessions")).toBe(0);
  });

  it("starts a free session with no day", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_sessions", { data: makeSession({ plan_id: null, day_id: null }) });
    const session = await startSession(actor, { traineeId: IDS.trainee });
    const inserted = actor.db.opsFor("workout_sessions").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ trainee_id: IDS.trainee, trainer_id: IDS.trainer, plan_id: null, day_id: null });
    expect(session.id).toBe(IDS.session);
    expect(actor.db.countFor("workout_days")).toBe(0);
  });

  it("stores plan_id from the database, not from input (plan as object)", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", {
      data: { id: IDS.day, plan: { id: "db-plan-00000000-0000-4000-8000-000000000000", trainer_id: IDS.trainer, trainee_id: IDS.trainee } },
    });
    actor.db.queue("workout_sessions", { data: makeSession() });
    await startSession(actor, { traineeId: IDS.trainee, dayId: IDS.day });
    const inserted = actor.db.opsFor("workout_sessions").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted.plan_id).toBe("db-plan-00000000-0000-4000-8000-000000000000");
    expect(inserted.day_id).toBe(IDS.day);
  });

  it("handles the plan relation arriving as an array", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", {
      data: { id: IDS.day, plan: [{ id: IDS.plan, trainer_id: IDS.trainer, trainee_id: IDS.trainee }] },
    });
    actor.db.queue("workout_sessions", { data: makeSession() });
    await startSession(actor, { traineeId: IDS.trainee, dayId: IDS.day });
    const inserted = actor.db.opsFor("workout_sessions").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted.plan_id).toBe(IDS.plan);
  });

  it("refuses a day whose plan belongs to another trainer (404)", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", {
      data: { id: IDS.day, plan: { id: IDS.plan, trainer_id: IDS.otherTrainer, trainee_id: IDS.trainee } },
    });
    await expect(startSession(actor, { traineeId: IDS.trainee, dayId: IDS.day })).rejects.toMatchObject({ status: 404 });
    expect(actor.db.countFor("workout_sessions")).toBe(0);
  });

  it("refuses a day whose plan belongs to another trainee (404)", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", {
      data: { id: IDS.day, plan: { id: IDS.plan, trainer_id: IDS.trainer, trainee_id: IDS.otherTrainer } },
    });
    await expect(startSession(actor, { traineeId: IDS.trainee, dayId: IDS.day })).rejects.toMatchObject({ status: 404 });
  });

  it("answers 404 when the day does not exist", async () => {
    const actor = makeActor();
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("workout_days", { data: null });
    await expect(startSession(actor, { traineeId: IDS.trainee, dayId: IDS.day })).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces a day read error and an insert error", async () => {
    const dayErr = makeActor();
    dayErr.db.queue("trainer_trainee_links", { data: makeLink() });
    dayErr.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    await expect(startSession(dayErr, { traineeId: IDS.trainee, dayId: IDS.day })).rejects.toMatchObject({ status: 500 });

    const insertErr = makeActor();
    insertErr.db.queue("trainer_trainee_links", { data: makeLink() });
    insertErr.db.queue("workout_sessions", { error: { code: "XX000", message: "boom" } });
    await expect(insertErr.db ? startSession(insertErr, { traineeId: IDS.trainee }) : null).rejects.toMatchObject({ status: 500 });
  });
});

describe("getSessionView", () => {
  it("refuses a session the trainer does not own (404)", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: null });
    await expect(getSessionView(actor, IDS.session)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces a database error loading the session", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { error: { code: "XX000", message: "boom" } });
    await expect(getSessionView(actor, IDS.session)).rejects.toMatchObject({ status: 500 });
  });

  it("tolerates a null result from the extra-exercise query", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession({ day_id: null }) });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    actor.db.queue("session_logs", { data: [makeLog({ exercise_id: OTHER_EXERCISE })] });
    actor.db.queue("exercises", { data: null }); // missing id, but the lookup returns nothing
    actor.db.queueRpc("exercise_history", { data: [] });
    const view = await getSessionView(actor, IDS.session);
    expect(view.exercises).toEqual({});
  });

  it("loads the planned day (sorted), the logs, and the exercise history", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession() }); // loadOwnedSession
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    actor.db.queue("workout_days", {
      data: {
        id: IDS.day,
        exercises: [
          { ...makeWorkoutExercise({ id: "we-b", position: 1, exercise_id: IDS.exercise }), exercise: makeExercise() },
          { ...makeWorkoutExercise({ id: "we-a", position: 0, exercise_id: "aa000000-0000-4000-8000-000000000009" }), exercise: makeExercise({ id: "aa000000-0000-4000-8000-000000000009" }) },
        ],
      },
    });
    actor.db.queue("session_logs", { data: [makeLog()] });
    actor.db.queueRpc("exercise_history", { data: [] });

    const view = await getSessionView(actor, IDS.session);
    expect(view.day?.exercises.map((exercise) => exercise.position)).toEqual([0, 1]);
    expect(Object.keys(view.exercises)).toContain(IDS.exercise);
    expect(view.logs).toHaveLength(1);
    expect(actor.db.opsFor("rpc:exercise_history")).toContainEqual(["rpc", [{ p_trainee: IDS.trainee, p_exercises: expect.any(Array), p_exclude_session: IDS.session }]]);
  });

  it("loads exercises that appear only in logs", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession({ day_id: null }) });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    actor.db.queue("session_logs", { data: [makeLog({ exercise_id: OTHER_EXERCISE })] });
    actor.db.queue("exercises", { data: [makeExercise({ id: OTHER_EXERCISE })] });
    actor.db.queueRpc("exercise_history", { data: [] });

    const view = await getSessionView(actor, IDS.session);
    expect(view.day).toBeNull();
    expect(Object.keys(view.exercises)).toContain(OTHER_EXERCISE);
    expect(actor.db.countFor("exercises")).toBe(1);
  });

  it("skips the extra exercises query when nothing is missing", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession({ day_id: null }) });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    // session_logs not queued => returns { data: null }, exercising the ?? [] fallback
    // no exercises => getExerciseHistory([]) returns {} without an RPC
    const view = await getSessionView(actor, IDS.session);
    expect(actor.db.countFor("exercises")).toBe(0);
    expect(actor.db.countFor("rpc:exercise_history")).toBe(0);
    expect(view.history).toEqual({});
  });

  it("answers 404 when the trainee profile is missing", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession({ day_id: null }) });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: null });
    actor.db.queue("session_logs", { data: [] });
    await expect(getSessionView(actor, IDS.session)).rejects.toMatchObject({ status: 404 });
  });

  it("surfaces an error from the trainee, day and logs queries", async () => {
    const traineeErr = makeActor();
    traineeErr.db.queue("workout_sessions", { data: makeSession({ day_id: null }) });
    traineeErr.db.queue("trainer_trainee_links", { data: makeLink() });
    traineeErr.db.queue("profiles", { error: { code: "XX000", message: "boom" } });
    traineeErr.db.queue("session_logs", { data: [] });
    await expect(getSessionView(traineeErr, IDS.session)).rejects.toMatchObject({ status: 500 });

    const dayErr = makeActor();
    dayErr.db.queue("workout_sessions", { data: makeSession() });
    dayErr.db.queue("trainer_trainee_links", { data: makeLink() });
    dayErr.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    dayErr.db.queue("workout_days", { error: { code: "XX000", message: "boom" } });
    dayErr.db.queue("session_logs", { data: [] });
    await expect(getSessionView(dayErr, IDS.session)).rejects.toMatchObject({ status: 500 });

    const logsErr = makeActor();
    logsErr.db.queue("workout_sessions", { data: makeSession({ day_id: null }) });
    logsErr.db.queue("trainer_trainee_links", { data: makeLink() });
    logsErr.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    logsErr.db.queue("session_logs", { error: { code: "XX000", message: "boom" } });
    await expect(getSessionView(logsErr, IDS.session)).rejects.toMatchObject({ status: 500 });
  });

  it("tolerates a day row with no exercises array", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("profiles", { data: makeProfile({ id: IDS.trainee, role: "trainee" }) });
    actor.db.queue("workout_days", { data: { id: IDS.day } }); // no exercises key
    actor.db.queue("session_logs", { data: [] });
    const view = await getSessionView(actor, IDS.session);
    expect(view.day?.exercises).toEqual([]);
  });
});

describe("getExerciseHistory", () => {
  it("returns {} for an empty id list without an RPC", async () => {
    const actor = makeActor();
    expect(await getExerciseHistory(actor, IDS.trainee, [])).toEqual({});
    expect(actor.db.countFor("rpc:exercise_history")).toBe(0);
  });

  it("coerces numeric strings and passes p_exclude_session", async () => {
    const actor = makeActor();
    actor.db.queueRpc("exercise_history", {
      data: [
        {
          exercise_id: IDS.exercise,
          best_weight_kg: "100",
          last_weight_kg: "90.5",
          last_reps: "8",
          last_logged_at: "2026-12-01T00:00:00Z",
        },
      ],
    });
    const history = await getExerciseHistory(actor, IDS.trainee, [IDS.exercise], IDS.session);
    expect(history[IDS.exercise]).toMatchObject({ best_weight_kg: 100, last_weight_kg: 90.5, last_reps: 8 });
    expect(actor.db.opsFor("rpc:exercise_history")).toContainEqual(["rpc", [{ p_trainee: IDS.trainee, p_exercises: [IDS.exercise], p_exclude_session: IDS.session }]]);
  });

  it("defaults p_exclude_session to null and tolerates no rows", async () => {
    const actor = makeActor();
    actor.db.queueRpc("exercise_history", { data: null });
    const history = await getExerciseHistory(actor, IDS.trainee, [IDS.exercise]);
    expect(history).toEqual({});
    expect(actor.db.opsFor("rpc:exercise_history")).toContainEqual(["rpc", [{ p_trainee: IDS.trainee, p_exercises: [IDS.exercise], p_exclude_session: null }]]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queueRpc("exercise_history", { error: { code: "XX000", message: "boom" } });
    await expect(getExerciseHistory(actor, IDS.trainee, [IDS.exercise])).rejects.toMatchObject({ status: 500 });
  });
});

describe("logSet", () => {
  const base = {
    sessionId: IDS.session,
    exerciseId: IDS.exercise,
    setNumber: 1,
    reps: 8,
    unit: "kg" as const,
    weight: 60,
  };

  function queueGate(actor: ReturnType<typeof makeActor>, session = makeSession()) {
    actor.db.queue("workout_sessions", { data: session });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
  }

  it("refuses a completed session (409) before checking exercises", async () => {
    const actor = makeActor();
    queueGate(actor, makeSession({ completed_at: "2026-12-10T00:00:00Z" }));
    await expect(logSet(actor, base)).rejects.toMatchObject({ status: 409 });
    expect(actor.db.countFor("exercises")).toBe(0);
  });

  it("converts pounds to kilograms and reports only badges past the watermark", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("badges", { data: { awarded_at: "2026-12-01T00:00:00Z" } }); // watermark
    actor.db.queue("session_logs", { data: makeLog({ weight_kg: 45.36 }) });
    actor.db.queue("badges", { data: [makeBadge({ title: "New PR" })] }); // badgesSince

    const result = await logSet(actor, { ...base, unit: "lb", weight: 100 });
    const inserted = actor.db.opsFor("session_logs").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted.weight_kg).toBe(45.36); // 100 lb -> kg
    expect(result.newBadges.map((badge) => badge.title)).toEqual(["New PR"]);
    expect(actor.db.opsFor("badges")).toContainEqual(["gt", ["awarded_at", "2026-12-01T00:00:00Z"]]);
  });

  it("rounds a kilogram weight and handles no prior badge", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("badges", { data: null }); // no watermark
    actor.db.queue("session_logs", { data: makeLog() });
    actor.db.queue("badges", { data: null });
    const result = await logSet(actor, { ...base, unit: "kg", weight: 60.129 });
    const inserted = actor.db.opsFor("session_logs").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted.weight_kg).toBe(60.13);
    expect(result.newBadges).toEqual([]);
    expect(actor.db.opsFor("badges").some(([method]) => method === "gt")).toBe(false);
  });

  it("refuses a weight over 1000 kg (400), after loading the session", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [makeExercise()] });
    await expect(logSet(actor, { ...base, unit: "kg", weight: 1500 })).rejects.toMatchObject({ status: 400 });
    expect(actor.db.countFor("session_logs")).toBe(0);
  });

  it("refuses an exercise the caller cannot use", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [] });
    await expect(logSet(actor, base)).rejects.toMatchObject({ status: 400 });
  });

  it("surfaces an insert error", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("badges", { data: null });
    actor.db.queue("session_logs", { error: { code: "XX000", message: "boom" } });
    await expect(logSet(actor, base)).rejects.toMatchObject({ status: 500 });
  });

  it("passes the optional workout exercise id through", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("badges", { data: null });
    actor.db.queue("session_logs", { data: makeLog() });
    actor.db.queue("badges", { data: null });
    await logSet(actor, { ...base, workoutExerciseId: IDS.workoutExercise, notes: "hard" });
    const inserted = actor.db.opsFor("session_logs").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ workout_exercise_id: IDS.workoutExercise, notes: "hard" });
  });

  it("defaults the optional workout exercise id and notes to null", async () => {
    const actor = makeActor();
    queueGate(actor);
    actor.db.queue("exercises", { data: [makeExercise()] });
    actor.db.queue("badges", { data: null });
    actor.db.queue("session_logs", { data: makeLog() });
    actor.db.queue("badges", { data: null });
    await logSet(actor, base);
    const inserted = actor.db.opsFor("session_logs").find(([method]) => method === "insert")![1][0] as Record<string, unknown>;
    expect(inserted).toMatchObject({ workout_exercise_id: null, notes: null });
  });
});

describe("deleteLog", () => {
  it("refuses a trainee outright", async () => {
    const actor = makeActor({ role: "trainee" });
    await expect(deleteLog(actor, IDS.log)).rejects.toMatchObject({ status: 403 });
    expect(actor.db.calls).toHaveLength(0);
  });

  it("answers 404 when the log is not found", async () => {
    const actor = makeActor();
    actor.db.queue("session_logs", { data: null });
    await expect(deleteLog(actor, IDS.log)).rejects.toMatchObject({ status: 404 });
  });

  it("deletes a log after re-checking session ownership", async () => {
    const actor = makeActor();
    actor.db.queue("session_logs", { data: { id: IDS.log, session_id: IDS.session } });
    actor.db.queue("workout_sessions", { data: makeSession() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("session_logs", {});
    await deleteLog(actor, IDS.log);
    expect(actor.db.opsFor("session_logs").filter(([method]) => method === "delete")).toHaveLength(1);
  });

  it("surfaces a read error and a delete error", async () => {
    const readErr = makeActor();
    readErr.db.queue("session_logs", { error: { code: "XX000", message: "boom" } });
    await expect(deleteLog(readErr, IDS.log)).rejects.toMatchObject({ status: 500 });

    const deleteErr = makeActor();
    deleteErr.db.queue("session_logs", { data: { id: IDS.log, session_id: IDS.session } });
    deleteErr.db.queue("workout_sessions", { data: makeSession() });
    deleteErr.db.queue("trainer_trainee_links", { data: makeLink() });
    deleteErr.db.queue("session_logs", { error: { code: "XX000", message: "boom" } });
    await expect(deleteLog(deleteErr, IDS.log)).rejects.toMatchObject({ status: 500 });
  });
});

describe("completeSession", () => {
  it("is idempotent for an already-completed session", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession({ completed_at: "2026-12-10T00:00:00Z" }) });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    const result = await completeSession(actor, IDS.session);
    expect(result.newBadges).toEqual([]);
    expect(actor.db.opsFor("workout_sessions").some(([method]) => method === "update")).toBe(false);
  });

  it("completes a session and returns new badges", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("badges", { data: { awarded_at: "2026-12-01T00:00:00Z" } });
    actor.db.queue("workout_sessions", { data: makeSession({ completed_at: "2026-12-20T12:00:00Z" }) });
    actor.db.queue("badges", { data: [makeBadge({ type: "streak", title: "5 in a row" })] });
    const result = await completeSession(actor, IDS.session);
    expect(result.newBadges.map((badge) => badge.title)).toEqual(["5 in a row"]);
    expect(actor.db.opsFor("workout_sessions").some(([method]) => method === "update")).toBe(true);
  });

  it("stores the notes when given", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("badges", { data: null });
    actor.db.queue("workout_sessions", { data: makeSession({ completed_at: "2026-12-20T12:00:00Z", notes: "great" }) });
    actor.db.queue("badges", { data: null });
    await completeSession(actor, IDS.session, "great");
    const updated = actor.db.opsFor("workout_sessions").find(([method]) => method === "update")![1][0] as Record<string, unknown>;
    expect(updated.notes).toBe("great");
  });

  it("surfaces an update error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: makeSession() });
    actor.db.queue("trainer_trainee_links", { data: makeLink() });
    actor.db.queue("badges", { data: null });
    actor.db.queue("workout_sessions", { error: { code: "XX000", message: "boom" } });
    await expect(completeSession(actor, IDS.session)).rejects.toMatchObject({ status: 500 });
  });
});

describe("listSessions", () => {
  it("sorts logs by time then set number", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", {
      data: [
        {
          ...makeSession(),
          logs: [
            makeLog({ id: "l3", logged_at: "2026-12-20T10:00:02Z", set_number: 1 }),
            makeLog({ id: "l1", logged_at: "2026-12-20T10:00:01Z", set_number: 2 }),
            makeLog({ id: "l2", logged_at: "2026-12-20T10:00:01Z", set_number: 1 }),
          ],
        },
      ],
    });
    const sessions = await listSessions(actor, IDS.trainee);
    expect(sessions[0].logs.map((log) => log.id)).toEqual(["l2", "l1", "l3"]);
    expect(actor.db.opsFor("workout_sessions")).toContainEqual(["limit", [30]]);
  });

  it("honours a custom limit and tolerates a session with no logs", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { data: [{ ...makeSession() }] });
    const sessions = await listSessions(actor, IDS.trainee, 5);
    expect(sessions[0].logs).toEqual([]);
    expect(actor.db.opsFor("workout_sessions")).toContainEqual(["limit", [5]]);
  });

  it("returns [] when there are none", async () => {
    const actor = makeActor();
    expect(await listSessions(actor, IDS.trainee)).toEqual([]);
  });

  it("surfaces a database error", async () => {
    const actor = makeActor();
    actor.db.queue("workout_sessions", { error: { code: "42501", message: "rls" } });
    await expect(listSessions(actor, IDS.trainee)).rejects.toMatchObject({ status: 403 });
  });
});
