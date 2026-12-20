/**
 * A fake Supabase client for unit tests.
 *
 * Every query builder method (select, eq, insert, order, ...) is recorded and
 * returns the builder, and awaiting the builder gives back the next result
 * you queued for that table. So a test reads like the service it tests:
 *
 *   const db = createSupabaseMock();
 *   db.queue("measurements", { data: [{ id: "m1" }] });          // 1st query on the table
 *   db.queue("measurements", { error: { code: "42501" } });      // 2nd query on the table
 *   db.queueRpc("exercise_history", { data: [] });
 *
 *   const rows = await listMeasurements(makeActor({ db }), TRAINEE);   // makeActor is in ./fixtures
 *
 *   expect(db.calls[0]).toMatchObject({ table: "measurements" });
 *   expect(db.opsFor("measurements")).toContainEqual(["eq", ["trainee_id", TRAINEE]]);
 *
 * A table with nothing queued answers { data: null, error: null, count: null }.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { vi } from "vitest";

export interface FakeResult {
  data?: unknown;
  error?: { code?: string; message?: string } | null;
  count?: number | null;
}

export interface RecordedCall {
  /** Table name, or "rpc:<function>" for an RPC. */
  table: string;
  /** Each builder call in order, e.g. ["eq", ["id", "123"]]. */
  ops: [string, unknown[]][];
}

const BUILDER_METHODS = [
  "select", "insert", "update", "upsert", "delete",
  "eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "ilike", "like", "or", "not",
  "order", "limit", "range", "single", "maybeSingle", "returns",
] as const;

export function createSupabaseMock() {
  const calls: RecordedCall[] = [];
  const queues = new Map<string, FakeResult[]>();

  function next(key: string) {
    const result = queues.get(key)?.shift() ?? {};
    return { data: result.data ?? null, error: result.error ?? null, count: result.count ?? null };
  }

  function builder(key: string, firstOp?: [string, unknown[]]) {
    const call: RecordedCall = { table: key, ops: firstOp ? [firstOp] : [] };
    calls.push(call);
    const self: Record<string, unknown> = {
      // Awaiting the builder (or calling .then) resolves with the queued result.
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(next(key)).then(resolve, reject),
    };
    for (const method of BUILDER_METHODS) {
      self[method] = (...args: unknown[]) => {
        call.ops.push([method, args]);
        return self;
      };
    }
    return self;
  }

  const auth = {
    getUser: vi.fn(async () => ({ data: { user: null }, error: null }) as unknown),
    getSession: vi.fn(async () => ({ data: { session: null }, error: null }) as unknown),
    signUp: vi.fn(async () => ({ data: { user: null, session: null }, error: null }) as unknown),
    signInWithPassword: vi.fn(async () => ({ data: { user: null, session: null }, error: null }) as unknown),
    signOut: vi.fn(async () => ({ error: null }) as unknown),
    resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null }) as unknown),
    updateUser: vi.fn(async () => ({ data: { user: null }, error: null }) as unknown),
    verifyOtp: vi.fn(async () => ({ data: {}, error: null }) as unknown),
    exchangeCodeForSession: vi.fn(async () => ({ data: {}, error: null }) as unknown),
    admin: { getUserById: vi.fn(async () => ({ data: { user: null }, error: null }) as unknown) },
  };

  const client = {
    from: (table: string) => builder(table),
    rpc: (fn: string, args?: unknown) => builder(`rpc:${fn}`, ["rpc", [args]]),
    auth,
  };

  return {
    /** Pass this wherever a SupabaseClient is expected. */
    client: client as unknown as SupabaseClient,
    auth,
    /** Every query made, in order. */
    calls,
    /** Queue the result of the next query on `table`. */
    queue(table: string, result: FakeResult) {
      queues.set(table, [...(queues.get(table) ?? []), result]);
    },
    /** Queue the result of the next call to an RPC function. */
    queueRpc(fn: string, result: FakeResult) {
      this.queue(`rpc:${fn}`, result);
    },
    /** All builder calls made on `table`, flattened across queries. */
    opsFor(table: string): [string, unknown[]][] {
      return calls.filter((call) => call.table === table).flatMap((call) => call.ops);
    },
    /** How many queries hit `table`. */
    countFor(table: string): number {
      return calls.filter((call) => call.table === table).length;
    },
  };
}

export type SupabaseMock = ReturnType<typeof createSupabaseMock>;
