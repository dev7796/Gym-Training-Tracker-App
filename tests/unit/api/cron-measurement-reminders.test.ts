/** Unit tests for src/app/api/cron/measurement-reminders/route.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseMock, type SupabaseMock } from "../../helpers/supabase";
import { body, call } from "./_helpers";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async () => true),
  measurementDueEmail: vi.fn((to: string, name: string, days: number) => ({ to, name, days })),
}));

import { createAdminClient } from "@/lib/supabase/admin";
import { measurementDueEmail, sendEmail } from "@/lib/email";
import { GET } from "@/app/api/cron/measurement-reminders/route";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "33333333-3333-4333-8333-333333333333";
const SECRET = "secret"; // expected header is "Bearer secret"

let db: SupabaseMock;

beforeEach(() => {
  db = createSupabaseMock();
  vi.mocked(createAdminClient).mockReturnValue(db.client);
  vi.stubEnv("CRON_SECRET", SECRET);
});

afterEach(() => vi.unstubAllEnvs());

function authorized() {
  return { headers: { authorization: `Bearer ${SECRET}` } };
}

describe("authorization (fails closed)", () => {
  it("returns 401 for everyone when no CRON_SECRET is configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const response = await call(GET, "/api/cron/measurement-reminders", authorized());
    expect(response.status).toBe(401);
    expect(await body(response)).toEqual({ error: { message: "Unauthorized" } });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("returns 401 for a wrong secret of the same length", async () => {
    const response = await call(GET, "/api/cron/measurement-reminders", { headers: { authorization: "Bearer wrongX" } });
    expect(response.status).toBe(401);
  });

  it("returns 401 for a header of the wrong length / missing header", async () => {
    expect((await call(GET, "/api/cron/measurement-reminders", { headers: { authorization: "Bearer x" } })).status).toBe(401);
    expect((await call(GET, "/api/cron/measurement-reminders")).status).toBe(401);
  });
});

describe("GET with the right secret", () => {
  it("runs the RPC, looks up each trainer once, emails per row, returns counts", async () => {
    db.queueRpc("create_measurement_reminders", {
      data: [
        { trainer_id: T1, trainee_id: "a", trainee_name: "Ana", days_since: 15 },
        { trainer_id: T1, trainee_id: "b", trainee_name: "Ben", days_since: 20 },
        { trainer_id: T2, trainee_id: "c", trainee_name: "Cid", days_since: 18 },
      ],
    });
    db.auth.admin.getUserById.mockImplementation(async (...args: unknown[]) => {
      const id = args[0] as string;
      return id === T1 ? { data: { user: { email: "t1@example.test" } }, error: null } : { data: { user: null }, error: null };
    });

    const response = await call(GET, "/api/cron/measurement-reminders", authorized());

    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({ data: { reminders: 3, emailed: 2 } });
    expect(db.calls).toContainEqual(expect.objectContaining({ table: "rpc:create_measurement_reminders" }));
    // one auth lookup per trainer, not per trainee
    expect(db.auth.admin.getUserById).toHaveBeenCalledTimes(2);
    expect(db.auth.admin.getUserById).toHaveBeenCalledWith(T1);
    expect(db.auth.admin.getUserById).toHaveBeenCalledWith(T2);
    // T2 has no address, so only the two T1 rows are emailed
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(measurementDueEmail).toHaveBeenCalledWith("t1@example.test", "Ana", 15);
  });

  it("does not count a row whose email send fails", async () => {
    db.queueRpc("create_measurement_reminders", {
      data: [{ trainer_id: T1, trainee_id: "a", trainee_name: "Ana", days_since: 15 }],
    });
    db.auth.admin.getUserById.mockResolvedValue({ data: { user: { email: "t1@example.test" } }, error: null });
    vi.mocked(sendEmail).mockResolvedValue(false);

    const response = await call(GET, "/api/cron/measurement-reminders", authorized());

    expect(await body(response)).toEqual({ data: { reminders: 1, emailed: 0 } });
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("treats a null RPC result as no rows", async () => {
    db.queueRpc("create_measurement_reminders", { data: null });
    const response = await call(GET, "/api/cron/measurement-reminders", authorized());
    expect(await body(response)).toEqual({ data: { reminders: 0, emailed: 0 } });
    expect(db.auth.admin.getUserById).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking the database message on an RPC error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.queueRpc("create_measurement_reminders", { error: { code: "XX000", message: "relation does not exist" } });

    const response = await call(GET, "/api/cron/measurement-reminders", authorized());

    expect(response.status).toBe(500);
    const payload = await body(response);
    expect(payload).toEqual({ error: { message: "Reminder job failed" } });
    expect(JSON.stringify(payload)).not.toContain("relation does not exist");
    expect(spy).toHaveBeenCalled();
  });
});
