// Covers src/lib/email.ts: skipped without RESEND_API_KEY, sends escaped HTML + text with
// the action link, returns false (never throws) on a Resend error or a thrown error, and
// the two message builders. escapeHtml/trainerSignupEmail wording live in lib.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ resendKey: undefined as string | undefined, from: "FitCoach <x@resend.dev>" }));
vi.mock("@/lib/env.server", () => ({
  serverEnv: {
    get resendApiKey() {
      return env.resendKey;
    },
    get emailFrom() {
      return env.from;
    },
  },
}));
vi.mock("@/lib/env", () => ({ publicEnv: { appUrl: "https://app.example.test", appName: "FitCoach" } }));

const resend = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: vi.fn(function (this: Record<string, unknown>) {
    this.emails = { send: resend.send };
  }),
}));

import { measurementDueEmail, sendEmail, trainerSignupEmail } from "@/lib/email";

beforeEach(() => {
  env.resendKey = "re_123";
  resend.send.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const message = {
  to: "coach@example.com",
  subject: "Hi",
  lines: ["First <b>line</b>.", "Second & line."],
  action: { label: "Open", path: "/trainer/notifications" },
};

describe("sendEmail", () => {
  it("skips (returns false) and logs when there is no API key", async () => {
    env.resendKey = undefined;
    expect(await sendEmail(message)).toBe(false);
    expect(resend.send).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalled();
  });

  it("sends escaped HTML and text that include the action link, and returns true", async () => {
    resend.send.mockResolvedValue({ error: null });
    expect(await sendEmail(message)).toBe(true);

    const sent = resend.send.mock.calls[0][0];
    expect(sent.from).toBe("FitCoach <x@resend.dev>");
    expect(sent.to).toBe("coach@example.com");
    expect(sent.text).toContain("Open: https://app.example.test/trainer/notifications");
    expect(sent.html).toContain("First &lt;b&gt;line&lt;/b&gt;.");
    expect(sent.html).toContain("Second &amp; line.");
    expect(sent.html).toContain('href="https://app.example.test/trainer/notifications"');
  });

  it("omits the link when the message has no action", async () => {
    resend.send.mockResolvedValue({ error: null });
    await sendEmail({ to: "a@b.c", subject: "s", lines: ["Only a line."] });
    const sent = resend.send.mock.calls[0][0];
    expect(sent.text).toBe("Only a line.");
    expect(sent.html).not.toContain("<a ");
  });

  it("returns false when Resend reports an error", async () => {
    resend.send.mockResolvedValue({ error: { message: "rejected" } });
    expect(await sendEmail(message)).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });

  it("returns false (never throws) when the send call throws", async () => {
    resend.send.mockRejectedValue(new Error("network"));
    expect(await sendEmail(message)).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});

describe("message builders", () => {
  it("builds the trainer sign-up alert", () => {
    const built = trainerSignupEmail("coach@example.com", "Ana");
    expect(built).toMatchObject({ to: "coach@example.com", subject: "New trainee request: Ana" });
    expect(built.action).toEqual({ label: "Review the request", path: "/trainer/notifications" });
  });

  it("builds the measurement-due reminder with the day count", () => {
    const built = measurementDueEmail("coach@example.com", "Ana", 21);
    expect(built.subject).toBe("Measurements due: Ana");
    expect(built.lines[0]).toContain("21 days");
    expect(built.action).toEqual({ label: "Open the roster", path: "/trainer" });
  });
});
