/**
 * Unit tests for src/lib/services/signup-alert.ts.
 * The admin client and the email sender are mocked; the alert must be sent
 * only when a pending link, a trainer email and a trainee row all exist, and
 * an email failure must never throw.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseMock, type SupabaseMock } from "../../helpers/supabase";
import { IDS } from "../../helpers/fixtures";

let admin: SupabaseMock;
const { sendEmail, trainerSignupEmail } = vi.hoisted(() => ({ sendEmail: vi.fn(), trainerSignupEmail: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail, trainerSignupEmail }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin.client }));

const { alertTrainerOfSignup } = await import("@/lib/services/signup-alert");

const SENTINEL_EMAIL = { to: "coach@example.test", subject: "x", lines: [] };

beforeEach(() => {
  admin = createSupabaseMock();
  vi.spyOn(console, "error").mockImplementation(() => {});
  trainerSignupEmail.mockReturnValue(SENTINEL_EMAIL);
  sendEmail.mockResolvedValue(true);
});

describe("alertTrainerOfSignup", () => {
  it("does nothing when there is no pending link", async () => {
    admin.queue("trainer_trainee_links", { data: null });
    await alertTrainerOfSignup(IDS.trainee);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(admin.countFor("profiles")).toBe(0);
  });

  it("does nothing when the trainer has no email", async () => {
    admin.queue("trainer_trainee_links", { data: { trainer_id: IDS.trainer } });
    admin.queue("profiles", { data: { full_name: "Ana" } });
    admin.auth.admin.getUserById.mockResolvedValue({ data: { user: { email: null } }, error: null });
    await alertTrainerOfSignup(IDS.trainee);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("does nothing when the trainee row is missing", async () => {
    admin.queue("trainer_trainee_links", { data: { trainer_id: IDS.trainer } });
    admin.queue("profiles", { data: null });
    admin.auth.admin.getUserById.mockResolvedValue({ data: { user: { email: "coach@example.test" } }, error: null });
    await alertTrainerOfSignup(IDS.trainee);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("sends the alert when the pending link, trainer email and trainee all exist", async () => {
    admin.queue("trainer_trainee_links", { data: { trainer_id: IDS.trainer } });
    admin.queue("profiles", { data: { full_name: "Ana Trainee" } });
    admin.auth.admin.getUserById.mockResolvedValue({ data: { user: { email: "coach@example.test" } }, error: null });

    await alertTrainerOfSignup(IDS.trainee);

    expect(trainerSignupEmail).toHaveBeenCalledWith("coach@example.test", "Ana Trainee");
    expect(sendEmail).toHaveBeenCalledWith(SENTINEL_EMAIL);
    // The link lookup is scoped to this trainee and the pending status.
    expect(admin.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["trainee_id", IDS.trainee]]);
    expect(admin.opsFor("trainer_trainee_links")).toContainEqual(["eq", ["status", "pending"]]);
  });

  it("never throws even when the admin client throws", async () => {
    admin = {
      client: {
        from: () => {
          throw new Error("admin boom");
        },
      },
    } as unknown as SupabaseMock;
    await expect(alertTrainerOfSignup(IDS.trainee)).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
});
