/**
 * In-memory Postgres (PGlite) that looks enough like Supabase to run
 * supabase/schema.sql and exercise its Row-Level Security for real.
 *
 * What is faked: the `auth` schema, the anon / authenticated / service_role
 * roles, and Supabase's default table grants. Everything in schema.sql runs
 * unchanged.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  grant usage on schema public, auth to anon, authenticated, service_role;

  -- Supabase grants everything on new public objects to these roles and
  -- relies on RLS to restrict them. Reproduce that so the test is honest.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export type Role = "anon" | "authenticated" | "service_role";

export interface TestDb {
  db: PGlite;
  /** Run the next queries as this signed-in user (or as anon / service role). */
  as(userId: string | null, role?: Role): Promise<void>;
  /** Back to the database owner: bypasses RLS, used for test setup. */
  asOwner(): Promise<void>;
  /** Insert an auth user the way Supabase Auth does; the trigger builds the profile. */
  signUp(meta: Record<string, unknown>): Promise<string>;
  rows<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export async function createTestDb(): Promise<TestDb> {
  const db = new PGlite();
  const root = path.resolve(__dirname, "../..");
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync(process.env.FITCOACH_TEST_SCHEMA ?? path.join(root, "supabase/schema.sql"), "utf8"));
  await db.exec(readFileSync(path.join(root, "supabase/seed.sql"), "utf8"));

  const asOwner = async () => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  };

  return {
    db,
    asOwner,
    async as(userId, role = "authenticated") {
      await db.exec(`reset role;`);
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? ""]);
      await db.exec(`set role ${role};`);
    },
    async signUp(meta) {
      await asOwner();
      const result = await db.query<{ id: string }>(
        `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
        [`${Math.random().toString(36).slice(2)}@example.test`, JSON.stringify(meta)],
      );
      return result.rows[0].id;
    },
    async rows<T>(sql: string, params: unknown[] = []) {
      const result = await db.query<T>(sql, params);
      return result.rows;
    },
  };
}
