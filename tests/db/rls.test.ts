/**
 * Security tests for supabase/schema.sql.
 *
 * Each rule is tested in BOTH directions: the person who is allowed
 * succeeds, and everyone else is refused. Runs against real Postgres
 * (PGlite) with the real policies, not mocks.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./harness";

let t: TestDb;
let trainerA: string;
let trainerB: string;
let traineeA: string; // active with trainer A
let traineeB: string; // active with trainer B
let traineeP: string; // pending with trainer A
let benchPress: string;

const DENIED = /row-level security|permission denied/i;

/** Runs a write that RLS should silently filter out and returns how many rows it touched. */
async function affected(sql: string, params: unknown[] = []): Promise<number> {
  const result = await t.db.query(sql, params);
  return result.affectedRows ?? 0;
}

beforeAll(async () => {
  t = await createTestDb();

  trainerA = await t.signUp({ role: "trainer", full_name: "Alex Trainer", username: "alex_coach" });
  trainerB = await t.signUp({ role: "trainer", full_name: "Blair Trainer", username: "blair_coach" });

  // Trainee A joins by invite code, B by username, P by directory id.
  const [{ invite_code }] = await t.rows<{ invite_code: string }>(
    `select invite_code from public.profiles where id = $1`, [trainerA],
  );
  traineeA = await t.signUp({ role: "trainee", full_name: "Ana Trainee", username: "ana", trainer_code: invite_code });
  traineeB = await t.signUp({ role: "trainee", full_name: "Ben Trainee", username: "ben", trainer_code: "blair_coach" });
  traineeP = await t.signUp({ role: "trainee", full_name: "Pat Pending", username: "pat", trainer_id: trainerA });

  [{ id: benchPress }] = await t.rows<{ id: string }>(
    `select id from public.exercises where name = 'Barbell Bench Press'`,
  );
});

describe("sign-up trigger", () => {
  it("creates a profile and gives trainers an invite code", async () => {
    await t.asOwner();
    const [trainer] = await t.rows<{ role: string; invite_code: string | null }>(
      `select role, invite_code from public.profiles where id = $1`, [trainerA],
    );
    expect(trainer.role).toBe("trainer");
    expect(trainer.invite_code).toMatch(/^[0-9A-F]{8}$/);

    const [trainee] = await t.rows<{ role: string; invite_code: string | null }>(
      `select role, invite_code from public.profiles where id = $1`, [traineeA],
    );
    expect(trainee.role).toBe("trainee");
    expect(trainee.invite_code).toBeNull();
  });

  it("treats any unknown role as trainee and fixes a bad username", async () => {
    const id = await t.signUp({ role: "admin", full_name: "  ", username: "Bad Name!" });
    const [profile] = await t.rows<{ role: string; username: string; full_name: string }>(
      `select role, username, full_name from public.profiles where id = $1`, [id],
    );
    expect(profile.role).toBe("trainee");
    expect(profile.username).toMatch(/^user_[0-9a-f]{10}$/);
    expect(profile.full_name).toBe("New member");
  });

  it("does not fail when the username is already taken", async () => {
    const id = await t.signUp({ role: "trainee", full_name: "Ana Two", username: "ana" });
    const [profile] = await t.rows<{ username: string }>(
      `select username from public.profiles where id = $1`, [id],
    );
    expect(profile.username).toMatch(/^ana_[0-9a-f]{6}$/);
  });

  it("links a new trainee as pending and notifies the trainer", async () => {
    await t.asOwner();
    const links = await t.rows<{ trainee_id: string; status: string }>(
      `select trainee_id, status from public.trainer_trainee_links where trainer_id = $1 order by requested_at`,
      [trainerA],
    );
    expect(links.map((l) => l.status)).toEqual(["pending", "pending"]);

    const notes = await t.rows<{ body: string }>(
      `select body from public.notifications where user_id = $1 and type = 'trainee_signup'`, [trainerA],
    );
    expect(notes.map((n) => n.body)).toContain(
      "New trainee Ana Trainee has signed up and requested to join your roster.",
    );
  });

  it("ignores a trainer_id that points at a trainee", async () => {
    const id = await t.signUp({ role: "trainee", full_name: "Sly", username: "sly_one", trainer_id: traineeA });
    const links = await t.rows(`select 1 from public.trainer_trainee_links where trainee_id = $1`, [id]);
    expect(links).toHaveLength(0);
  });
});

describe("roster approval", () => {
  it("a trainee cannot approve their own request", async () => {
    await t.as(traineeA);
    expect(await affected(
      `update public.trainer_trainee_links set status = 'active' where trainee_id = $1`, [traineeA],
    )).toBe(0);
  });

  it("another trainer cannot approve it either", async () => {
    await t.as(trainerB);
    expect(await affected(
      `update public.trainer_trainee_links set status = 'active' where trainee_id = $1`, [traineeA],
    )).toBe(0);
  });

  it("a trainer cannot record data for a trainee who is still pending", async () => {
    await t.as(trainerA);
    await expect(
      t.db.query(`insert into public.measurements (trainee_id, weight_kg) values ($1, 80)`, [traineeA]),
    ).rejects.toThrow(DENIED);
  });

  it("the trainee's own trainer approves, and the trainee is told", async () => {
    await t.as(trainerA);
    expect(await affected(
      `update public.trainer_trainee_links set status = 'active' where trainee_id = $1`, [traineeA],
    )).toBe(1);
    await t.as(trainerB);
    expect(await affected(
      `update public.trainer_trainee_links set status = 'active' where trainee_id = $1`, [traineeB],
    )).toBe(1);

    await t.as(traineeA);
    const notes = await t.rows<{ type: string }>(`select type from public.notifications`);
    expect(notes.map((n) => n.type)).toContain("link_approved");
  });

  it("a trainee who is still pending stays locked, and their trainer cannot see plans or logs for them", async () => {
    await t.as(trainerA);
    await expect(
      t.db.query(`insert into public.measurements (trainee_id, weight_kg) values ($1, 70)`, [traineeP]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`insert into public.workout_plans (trainer_id, trainee_id, title) values ($1, $2, 'Early')`, [trainerA, traineeP]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`insert into public.trainee_details (trainee_id, height_cm) values ($1, 170)`, [traineeP]),
    ).rejects.toThrow(DENIED);
  });

  it("a link cannot be moved to another trainer", async () => {
    await t.as(trainerA);
    await expect(
      t.db.query(`update public.trainer_trainee_links set trainer_id = $1 where trainee_id = $2`, [trainerB, traineeA]),
    ).rejects.toThrow(DENIED);
  });

  it("a trainee with no trainer can request one, but only as pending", async () => {
    const loner = await t.signUp({ role: "trainee", full_name: "Lee Loner", username: "lee_loner" });
    await t.as(loner);
    await expect(
      t.db.query(
        `insert into public.trainer_trainee_links (trainer_id, trainee_id, status) values ($1, $2, 'active')`,
        [trainerA, loner],
      ),
    ).rejects.toThrow(DENIED);
    expect(await affected(
      `insert into public.trainer_trainee_links (trainer_id, trainee_id) values ($1, $2)`, [trainerA, loner],
    )).toBe(1);
  });
});

describe("profiles", () => {
  it("a trainer sees their own trainees but not another trainer's", async () => {
    await t.as(trainerA);
    const names = (await t.rows<{ full_name: string }>(`select full_name from public.profiles`)).map((p) => p.full_name);
    expect(names).toContain("Ana Trainee");
    expect(names).toContain("Pat Pending");
    expect(names).not.toContain("Ben Trainee");
    expect(names).not.toContain("Blair Trainer");
  });

  it("a trainee sees themselves and their trainer only", async () => {
    await t.as(traineeA);
    const names = (await t.rows<{ full_name: string }>(`select full_name from public.profiles`)).map((p) => p.full_name);
    expect(names.sort()).toEqual(["Alex Trainer", "Ana Trainee"]);
  });

  it("nobody can promote themselves to trainer", async () => {
    await t.as(traineeA);
    await expect(
      t.db.query(`update public.profiles set role = 'trainer' where id = $1`, [traineeA]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`update public.profiles set invite_code = 'HACKED01' where id = $1`, [traineeA]),
    ).rejects.toThrow(DENIED);
  });

  it("a user can edit their own name but not someone else's", async () => {
    await t.as(traineeA);
    expect(await affected(`update public.profiles set full_name = 'Ana T.' where id = $1`, [traineeA])).toBe(1);
    expect(await affected(`update public.profiles set full_name = 'Hacked' where id = $1`, [trainerA])).toBe(0);
    await t.asOwner();
    await t.db.query(`update public.profiles set full_name = 'Ana Trainee' where id = $1`, [traineeA]);
  });

  it("a visitor who is not signed in cannot read any table", async () => {
    await t.as(null, "anon");
    for (const table of ["profiles", "measurements", "workout_plans", "session_logs", "badges", "notifications"]) {
      await expect(t.db.query(`select * from public.${table}`)).rejects.toThrow(DENIED);
    }
  });
});

describe("public trainer directory", () => {
  it("is searchable without an account and leaks no private columns", async () => {
    await t.as(null, "anon");
    const found = await t.rows<Record<string, unknown>>(`select * from public.search_trainers('alex')`);
    expect(found).toHaveLength(1);
    expect(Object.keys(found[0]).sort()).toEqual(["avatar_url", "bio", "full_name", "id", "specialties", "username"]);
  });

  it("hides trainers who opted out, but an exact invite code still finds them", async () => {
    await t.asOwner();
    await t.db.query(`update public.profiles set is_public = false where id = $1`, [trainerB]);
    const [{ invite_code }] = await t.rows<{ invite_code: string }>(
      `select invite_code from public.profiles where id = $1`, [trainerB],
    );

    await t.as(null, "anon");
    expect(await t.rows(`select * from public.search_trainers('')`)).toHaveLength(1);
    expect(await t.rows(`select * from public.find_trainer_by_code($1)`, [invite_code.toLowerCase()])).toHaveLength(1);
    expect(await t.rows(`select * from public.find_trainer_by_code('')`)).toHaveLength(0);
    expect(await t.rows(`select * from public.find_trainer_by_code('ana')`)).toHaveLength(0); // a trainee
  });

  it("treats % and _ in the search box as plain text", async () => {
    await t.as(null, "anon");
    expect(await t.rows(`select * from public.search_trainers('%')`)).toHaveLength(0);
  });
});

describe("measurements", () => {
  it("the trainer records them; recorded_by is stamped by the server", async () => {
    await t.as(trainerA);
    await t.db.query(
      `insert into public.measurements (trainee_id, recorded_by, weight_kg, body_fat_pct, measured_at)
       values ($1, $2, 80, 25, now() - interval '28 days')`,
      [traineeA, trainerB], // tries to blame trainer B
    );
    const [row] = await t.rows<{ recorded_by: string }>(`select recorded_by from public.measurements`);
    expect(row.recorded_by).toBe(trainerA);
  });

  it("another trainer cannot read or write them", async () => {
    await t.as(trainerB);
    expect(await t.rows(`select * from public.measurements where trainee_id = $1`, [traineeA])).toHaveLength(0);
    await expect(
      t.db.query(`insert into public.measurements (trainee_id, weight_kg) values ($1, 70)`, [traineeA]),
    ).rejects.toThrow(DENIED);
    expect(await affected(`update public.measurements set weight_kg = 1 where trainee_id = $1`, [traineeA])).toBe(0);
    expect(await affected(`delete from public.measurements where trainee_id = $1`, [traineeA])).toBe(0);
  });

  it("the trainee can read their own but is strictly read-only", async () => {
    await t.as(traineeA);
    expect(await t.rows(`select * from public.measurements`)).toHaveLength(1);
    await expect(
      t.db.query(`insert into public.measurements (trainee_id, weight_kg) values ($1, 60)`, [traineeA]),
    ).rejects.toThrow(DENIED);
    expect(await affected(`update public.measurements set weight_kg = 60`)).toBe(0);
    expect(await affected(`delete from public.measurements`)).toBe(0);
  });

  it("a different trainee sees nothing", async () => {
    await t.as(traineeB);
    expect(await t.rows(`select * from public.measurements`)).toHaveLength(0);
  });

  it("awards weight-loss and body-fat badges against the first weigh-in", async () => {
    await t.as(trainerA);
    await t.db.query(
      `insert into public.measurements (trainee_id, weight_kg, body_fat_pct, measured_at)
       values ($1, 77.9, 24.5, now() - interval '14 days')`, [traineeA],
    );
    let keys = (await t.rows<{ dedupe_key: string }>(
      `select dedupe_key from public.badges where trainee_id = $1 order by dedupe_key`, [traineeA],
    )).map((b) => b.dedupe_key);
    expect(keys).toEqual(["weight_loss:1"]); // 2.1 kg down, 0.5 points of fat: one badge

    await t.db.query(
      `insert into public.measurements (trainee_id, weight_kg, body_fat_pct) values ($1, 75.5, 22.9)`, [traineeA],
    );
    keys = (await t.rows<{ dedupe_key: string }>(
      `select dedupe_key from public.badges where trainee_id = $1 order by dedupe_key`, [traineeA],
    )).map((b) => b.dedupe_key);
    expect(keys).toEqual(["body_fat:1", "body_fat:2", "weight_loss:1", "weight_loss:2"]);
  });

  it("returns one 'latest measurement' row per trainee, and only for the caller's own trainees", async () => {
    await t.as(trainerA);
    const mine = await t.rows<{ trainee_id: string; measured_at: string }>(
      `select * from public.latest_measurements($1::uuid[])`, [`{${traineeA},${traineeB}}`],
    );
    expect(mine.map((row) => row.trainee_id)).toEqual([traineeA]); // B belongs to another trainer
    const [{ newest }] = await t.rows<{ newest: string }>(
      `select max(measured_at) as newest from public.measurements where trainee_id = $1`, [traineeA],
    );
    expect(new Date(mine[0].measured_at).getTime()).toBe(new Date(newest).getTime());

    await t.as(trainerB);
    expect(await t.rows(`select * from public.latest_measurements($1::uuid[])`, [`{${traineeA}}`])).toHaveLength(0);
    await t.as(null, "anon");
    await expect(t.db.query(`select * from public.latest_measurements($1::uuid[])`, [`{${traineeA}}`])).rejects.toThrow(DENIED);
  });

  it("back-filling an old weigh-in awards nothing", async () => {
    await t.as(trainerA);
    await t.db.query(
      `insert into public.measurements (trainee_id, weight_kg, measured_at) values ($1, 60, now() - interval '20 days')`,
      [traineeA],
    );
    const [{ count }] = await t.rows<{ count: number }>(
      `select count(*)::int as count from public.badges where trainee_id = $1`, [traineeA],
    );
    expect(count).toBe(4);
  });
});

describe("workout plans", () => {
  let planId: string;
  let dayId: string;

  it("a trainer builds a draft for their own trainee only", async () => {
    await t.as(trainerA);
    [{ id: planId }] = await t.rows<{ id: string }>(
      `insert into public.workout_plans (trainer_id, trainee_id, title) values ($1, $2, 'Strength block') returning id`,
      [trainerA, traineeA],
    );
    [{ id: dayId }] = await t.rows<{ id: string }>(
      `insert into public.workout_days (plan_id, day_number, title) values ($1, 1, 'Day 1 / Monday') returning id`,
      [planId],
    );
    await t.db.query(
      `insert into public.workout_exercises (day_id, exercise_id, target_sets, target_reps) values ($1, $2, 4, '8-10')`,
      [dayId, benchPress],
    );

    await expect(
      t.db.query(`insert into public.workout_plans (trainer_id, trainee_id, title) values ($1, $2, 'x')`, [trainerA, traineeB]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`insert into public.workout_plans (trainer_id, trainee_id, title) values ($1, $2, 'x')`, [trainerB, traineeA]),
    ).rejects.toThrow(DENIED);
  });

  it("a draft is invisible to the trainee and to other trainers", async () => {
    await t.as(traineeA);
    expect(await t.rows(`select * from public.workout_plans`)).toHaveLength(0);
    expect(await t.rows(`select * from public.workout_days`)).toHaveLength(0);
    expect(await t.rows(`select * from public.workout_exercises`)).toHaveLength(0);
    await t.as(trainerB);
    expect(await t.rows(`select * from public.workout_plans`)).toHaveLength(0);
    expect(await t.rows(`select * from public.workout_days`)).toHaveLength(0);
  });

  it("the trainee cannot publish it themselves", async () => {
    await t.as(traineeA);
    expect(await affected(`update public.workout_plans set status = 'published' where id = $1`, [planId])).toBe(0);
  });

  it("sharing makes it visible and notifies the trainee", async () => {
    await t.as(trainerA);
    expect(await affected(`update public.workout_plans set status = 'published' where id = $1`, [planId])).toBe(1);

    await t.as(traineeA);
    const [plan] = await t.rows<{ title: string; published_at: string | null }>(`select title, published_at from public.workout_plans`);
    expect(plan.title).toBe("Strength block");
    expect(plan.published_at).not.toBeNull();
    expect(await t.rows(`select * from public.workout_days`)).toHaveLength(1);
    expect(await t.rows(`select * from public.workout_exercises`)).toHaveLength(1);
    const types = (await t.rows<{ type: string }>(`select type from public.notifications`)).map((n) => n.type);
    expect(types).toContain("plan_published");
  });

  it("a published plan is still read-only for the trainee", async () => {
    await t.as(traineeA);
    expect(await affected(`update public.workout_plans set title = 'mine now'`)).toBe(0);
    expect(await affected(`update public.workout_exercises set target_sets = 1`)).toBe(0);
    expect(await affected(`delete from public.workout_days`)).toBe(0);
    await expect(
      t.db.query(`insert into public.workout_days (plan_id, day_number, title) values ($1, 2, 'Day 2')`, [planId]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`insert into public.workout_exercises (day_id, exercise_id) values ($1, $2)`, [dayId, benchPress]),
    ).rejects.toThrow(DENIED);
  });

  it("another trainer cannot edit it", async () => {
    await t.as(trainerB);
    expect(await affected(`update public.workout_plans set title = 'stolen' where id = $1`, [planId])).toBe(0);
    await expect(
      t.db.query(`insert into public.workout_days (plan_id, day_number, title) values ($1, 3, 'Day 3')`, [planId]),
    ).rejects.toThrow(DENIED);
  });
});

describe("live sessions, PR and streak badges", () => {
  async function runSession(weight: number, daysAgo: number): Promise<string> {
    await t.as(trainerA);
    const [{ id }] = await t.rows<{ id: string }>(
      `insert into public.workout_sessions (trainee_id, trainer_id, started_at)
       values ($1, $2, now() - make_interval(days => $3)) returning id`,
      [traineeA, trainerA, daysAgo],
    );
    await t.db.query(
      `insert into public.session_logs (session_id, trainee_id, exercise_id, set_number, weight_kg, reps, logged_at)
       values ($1, $2, $3, 1, $4, 8, now() - make_interval(days => $5))`,
      [id, traineeB /* spoofed on purpose */, benchPress, weight, daysAgo],
    );
    await t.db.query(
      `update public.workout_sessions set completed_at = now() - make_interval(days => $2) where id = $1`,
      [id, daysAgo],
    );
    return id;
  }

  it("takes the trainee from the session, not from the request", async () => {
    await runSession(60, 12);
    await t.asOwner();
    const [log] = await t.rows<{ trainee_id: string; logged_by: string }>(`select trainee_id, logged_by from public.session_logs`);
    expect(log.trainee_id).toBe(traineeA);
    expect(log.logged_by).toBe(trainerA);
  });

  it("the first lift sets a baseline and gives no PR badge", async () => {
    await t.asOwner();
    expect(await t.rows(`select 1 from public.badges where type = 'personal_record'`)).toHaveLength(0);
  });

  it("a lighter lift gives nothing; a heavier one gives one PR badge", async () => {
    await runSession(55, 8);
    await t.asOwner();
    expect(await t.rows(`select 1 from public.badges where type = 'personal_record'`)).toHaveLength(0);

    const sessionId = await runSession(65, 4);
    // A second, heavier set in the same session updates the badge instead of adding one.
    await t.as(trainerA);
    await t.db.query(
      `insert into public.session_logs (session_id, trainee_id, exercise_id, set_number, weight_kg, reps)
       values ($1, $2, $3, 2, 67.5, 5)`, [sessionId, traineeA, benchPress],
    );
    await t.asOwner();
    const badges = await t.rows<{ title: string; metadata: { weight_kg: number; previous_kg: number } }>(
      `select title, metadata from public.badges where type = 'personal_record'`,
    );
    expect(badges).toHaveLength(1);
    expect(badges[0].title).toBe("New PR: Barbell Bench Press");
    expect(Number(badges[0].metadata.weight_kg)).toBe(67.5);
    expect(Number(badges[0].metadata.previous_kg)).toBe(60);
  });

  it("three completed sessions in a row earn the streak badge", async () => {
    await t.asOwner();
    const keys = (await t.rows<{ dedupe_key: string }>(
      `select dedupe_key from public.badges where type = 'streak'`,
    )).map((b) => b.dedupe_key);
    expect(keys).toEqual(["streak:3"]);
  });

  it("a badge notifies both the trainee and the trainer", async () => {
    await t.asOwner();
    const rows = await t.rows<{ user_id: string }>(
      `select user_id from public.notifications where type = 'badge_awarded' and data ->> 'badge_type' = 'streak'`,
    );
    expect(rows.map((r) => r.user_id).sort()).toEqual([trainerA, traineeA].sort());
  });

  it("returns the best and the most recent lift for the tracker", async () => {
    await t.as(trainerA);
    const [history] = await t.rows<{ best_weight_kg: string; last_weight_kg: string }>(
      `select * from public.exercise_history($1, $2::uuid[])`, [traineeA, [benchPress]],
    );
    expect(Number(history.best_weight_kg)).toBe(67.5);
    expect(Number(history.last_weight_kg)).toBe(67.5);

    await t.as(trainerB); // not their trainee: RLS hides the logs
    expect(await t.rows(`select * from public.exercise_history($1, $2::uuid[])`, [traineeA, [benchPress]])).toHaveLength(0);
  });

  it("the trainee can read logs and badges but cannot write either", async () => {
    await t.as(traineeA);
    expect((await t.rows(`select * from public.session_logs`)).length).toBeGreaterThan(0);
    expect((await t.rows(`select * from public.badges`)).length).toBeGreaterThan(0);

    const [{ id: sessionId }] = await t.rows<{ id: string }>(`select id from public.workout_sessions limit 1`);
    await expect(
      t.db.query(
        `insert into public.session_logs (session_id, trainee_id, exercise_id, weight_kg, reps) values ($1, $2, $3, 500, 1)`,
        [sessionId, traineeA, benchPress],
      ),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`insert into public.workout_sessions (trainee_id, trainer_id) values ($1, $1)`, [traineeA]),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(
        `insert into public.badges (trainee_id, type, title, dedupe_key) values ($1, 'streak', 'Cheat', 'cheat')`,
        [traineeA],
      ),
    ).rejects.toThrow(DENIED);
    expect(await affected(`update public.session_logs set weight_kg = 999`)).toBe(0);
    expect(await affected(`delete from public.badges`)).toBe(0);
  });

  it("another trainer cannot log into this trainee's session", async () => {
    await t.asOwner();
    const [{ id: sessionId }] = await t.rows<{ id: string }>(`select id from public.workout_sessions limit 1`);
    await t.as(trainerB);
    await expect(
      t.db.query(
        `insert into public.session_logs (session_id, trainee_id, exercise_id, weight_kg, reps) values ($1, $2, $3, 10, 1)`,
        [sessionId, traineeA, benchPress],
      ),
    ).rejects.toThrow(DENIED);
  });
});

describe("exercise library", () => {
  it("everyone signed in reads the seeded library across all seven groups", async () => {
    await t.as(traineeA);
    const groups = await t.rows<{ category: string; n: number }>(
      `select category::text, count(*)::int as n from public.exercises where is_global group by category`,
    );
    expect(groups.map((g) => g.category).sort()).toEqual(
      ["arms", "back", "cardio", "chest", "core", "legs", "shoulders"],
    );
    for (const group of groups) expect(group.n).toBeGreaterThanOrEqual(15);
  });

  it("only trainers add custom exercises, and only as their own", async () => {
    await t.as(traineeA);
    await expect(
      t.db.query(`insert into public.exercises (name, category, created_by) values ('Mine', 'core', $1)`, [traineeA]),
    ).rejects.toThrow(DENIED);

    await t.as(trainerA);
    await expect(
      t.db.query(`insert into public.exercises (name, category, is_global) values ('Fake global', 'core', true)`),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`insert into public.exercises (name, category, created_by) values ('Not mine', 'core', $1)`, [trainerB]),
    ).rejects.toThrow(DENIED);
    expect(await affected(
      `insert into public.exercises (name, category, created_by) values ('Sled Push', 'legs', $1)`, [trainerA],
    )).toBe(1);
  });

  it("a custom exercise is seen by its trainer and that trainer's trainees only", async () => {
    await t.as(traineeA);
    expect(await t.rows(`select 1 from public.exercises where name = 'Sled Push'`)).toHaveLength(1);
    await t.as(trainerB);
    expect(await t.rows(`select 1 from public.exercises where name = 'Sled Push'`)).toHaveLength(0);
    await t.as(traineeB);
    expect(await t.rows(`select 1 from public.exercises where name = 'Sled Push'`)).toHaveLength(0);
  });

  it("nobody can edit or delete a global exercise", async () => {
    await t.as(trainerA);
    expect(await affected(`update public.exercises set name = 'Hacked' where id = $1`, [benchPress])).toBe(0);
    expect(await affected(`delete from public.exercises where is_global`)).toBe(0);
  });
});

describe("notifications", () => {
  it("cannot be forged by a client", async () => {
    await t.as(trainerA);
    await expect(
      t.db.query(
        `insert into public.notifications (user_id, type, title) values ($1, 'badge_awarded', 'Fake')`, [traineeA],
      ),
    ).rejects.toThrow(DENIED);
    await expect(
      t.db.query(`select public.notify($1, 'badge_awarded', 'Fake', 'x', '{}'::jsonb)`, [traineeA]),
    ).rejects.toThrow(DENIED);
  });

  it("are private to their owner", async () => {
    await t.as(trainerB);
    const owners = await t.rows<{ user_id: string }>(`select distinct user_id from public.notifications`);
    expect(owners.map((o) => o.user_id)).toEqual([trainerB]);
  });

  it("can be marked read by the owner, but their text cannot be changed", async () => {
    await t.as(trainerA);
    expect(await affected(`update public.notifications set read_at = now()`)).toBeGreaterThan(0);
    await expect(t.db.query(`update public.notifications set title = 'edited'`)).rejects.toThrow(DENIED);
    expect(await affected(`update public.notifications set read_at = now() where user_id = $1`, [traineeA])).toBe(0);
  });
});

describe("14-day measurement reminder job", () => {
  it("cannot be run from a browser session", async () => {
    await t.as(trainerA);
    await expect(t.db.query(`select * from public.create_measurement_reminders()`)).rejects.toThrow(DENIED);
    await t.as(null, "anon");
    await expect(t.db.query(`select * from public.create_measurement_reminders()`)).rejects.toThrow(DENIED);
  });

  it("reminds once for an overdue trainee and skips one measured recently", async () => {
    // Trainee B has an active link and no measurement for 15 days.
    await t.asOwner();
    await t.db.query(
      `update public.trainer_trainee_links set responded_at = now() - interval '15 days' where trainee_id = $1`,
      [traineeB],
    );

    await t.as(null, "service_role");
    const first = await t.rows<{ trainee_id: string; days_since: number }>(
      `select * from public.create_measurement_reminders()`,
    );
    expect(first.map((r) => r.trainee_id)).toEqual([traineeB]); // trainee A was measured today
    expect(first[0].days_since).toBe(15);

    const second = await t.rows(`select * from public.create_measurement_reminders()`);
    expect(second).toHaveLength(0); // no duplicate the next day

    await t.asOwner();
    const notes = await t.rows<{ user_id: string }>(
      `select user_id from public.notifications where type = 'measurement_due'`,
    );
    expect(notes.map((n) => n.user_id).sort()).toEqual([trainerB, traineeB].sort());
  });
});
