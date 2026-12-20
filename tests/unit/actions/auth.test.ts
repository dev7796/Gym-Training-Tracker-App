/**
 * Unit tests for src/actions/auth.ts. These actions run before a session
 * exists, so next/headers, next/navigation, next/server, the Supabase server
 * client, captcha, rate limiting and the roster/signup-alert services are all
 * mocked. serverEnv.captchaMode reads CAPTCHA_MODE, set with vi.stubEnv.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { createSupabaseMock, type SupabaseMock } from "../../helpers/supabase";
import { IDS } from "../../helpers/fixtures";

const headerStore = new Headers({ "x-forwarded-for": "203.0.113.7" });

vi.mock("next/headers", () => ({ headers: async () => headerStore }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  }),
}));
vi.mock("next/server", () => ({ after: (task: () => unknown) => task() }));
vi.mock("@/lib/captcha", () => ({ verifyCaptcha: vi.fn(async () => {}) }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn(async () => {}), clientIp: vi.fn(() => "203.0.113.7") }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/services/roster", () => ({
  isUsernameAvailable: vi.fn(async () => true),
  findTrainerByCode: vi.fn(),
  searchTrainers: vi.fn(),
}));
vi.mock("@/lib/services/signup-alert", () => ({ alertTrainerOfSignup: vi.fn(async () => {}) }));

import { redirect } from "next/navigation";
import { verifyCaptcha } from "@/lib/captcha";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { findTrainerByCode, isUsernameAvailable, searchTrainers } from "@/lib/services/roster";
import { alertTrainerOfSignup } from "@/lib/services/signup-alert";
import {
  checkTrainerCodeAction,
  logInAction,
  logOutAction,
  requestPasswordResetAction,
  searchTrainersAction,
  signUpAction,
  updatePasswordAction,
} from "@/actions/auth";

let db: SupabaseMock;

type SignUpArg = { options: { captchaToken?: string; data: Record<string, unknown> } };
type SignInArg = { options: { captchaToken?: string } };
const firstArg = <T>(fn: { mock: { calls: unknown[][] } }): T => fn.mock.calls[0]![0] as T;

beforeEach(() => {
  db = createSupabaseMock();
  vi.mocked(createClient).mockResolvedValue(db.client);
  vi.mocked(isUsernameAvailable).mockResolvedValue(true);
  vi.stubEnv("CAPTCHA_MODE", "app");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const signupInput = {
  role: "trainer" as const,
  fullName: "Alex Coach",
  username: "alex_coach",
  email: "alex@example.test",
  password: "sup3rsecret",
  captchaToken: "tok",
};

describe("signUpAction", () => {
  it("rate limits per IP, verifies the captcha in 'app' mode and passes no token to Supabase", async () => {
    db.auth.signUp.mockResolvedValue({ data: { user: { id: IDS.trainer, identities: [{ id: "i" }] }, session: null }, error: null });

    const result = await signUpAction(signupInput);

    expect(enforceRateLimit).toHaveBeenCalledWith("auth", "signup:203.0.113.7");
    expect(verifyCaptcha).toHaveBeenCalledWith("tok", "203.0.113.7");
    const options = firstArg<SignUpArg>(db.auth.signUp).options;
    expect(options.captchaToken).toBeUndefined();
    expect(options.data).toEqual({ role: "trainer", full_name: "Alex Coach", username: "alex_coach" });
    expect(result).toEqual({ ok: true, data: { needsEmailConfirmation: true, redirectTo: "/verify-email?email=alex%40example.test" } });
  });

  it("in 'supabase' mode passes the token to Supabase and never calls verifyCaptcha", async () => {
    vi.stubEnv("CAPTCHA_MODE", "supabase");
    db.auth.signUp.mockResolvedValue({ data: { user: { id: IDS.trainer, identities: [{ id: "i" }] }, session: { access_token: "a" } }, error: null });

    const result = await signUpAction(signupInput);

    expect(verifyCaptcha).not.toHaveBeenCalled();
    expect(firstArg<SignUpArg>(db.auth.signUp).options.captchaToken).toBe("tok");
    expect(result).toEqual({ ok: true, data: { needsEmailConfirmation: false, redirectTo: "/trainer" } });
  });

  it("in 'supabase' mode refuses a missing captcha token before touching Supabase", async () => {
    vi.stubEnv("CAPTCHA_MODE", "supabase");

    const result = await signUpAction({ ...signupInput, captchaToken: "" });

    expect(result).toEqual({ ok: false, error: "Please complete the security check.", fieldErrors: undefined });
    expect(db.auth.signUp).not.toHaveBeenCalled();
  });

  it("returns fieldErrors.username when the username is taken", async () => {
    vi.mocked(isUsernameAvailable).mockResolvedValue(false);

    const result = await signUpAction(signupInput);

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toEqual({ username: ["That username is taken."] });
    expect(db.auth.signUp).not.toHaveBeenCalled();
  });

  it("looks up an unknown trainer code and returns fieldErrors.trainerCode", async () => {
    vi.mocked(findTrainerByCode).mockResolvedValue(null);

    const result = await signUpAction({
      role: "trainee",
      fullName: "Ana Trainee",
      username: "ana",
      email: "ana@example.test",
      password: "sup3rsecret",
      trainerCode: "NOPE",
      captchaToken: "tok",
    });

    expect(findTrainerByCode).toHaveBeenCalledWith("NOPE");
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toEqual({ trainerCode: ["No trainer matches that code or username."] });
    expect(db.auth.signUp).not.toHaveBeenCalled();
  });

  it("never sends trainer_id for a trainer even when one is supplied", async () => {
    db.auth.signUp.mockResolvedValue({ data: { user: { id: IDS.trainer, identities: [{ id: "i" }] }, session: null }, error: null });

    await signUpAction({ ...signupInput, trainerId: IDS.trainer });

    expect(firstArg<SignUpArg>(db.auth.signUp).options.data).not.toHaveProperty("trainer_id");
    expect(alertTrainerOfSignup).not.toHaveBeenCalled();
  });

  it("sends trainer_id and alerts the trainer for a new trainee who picked one (id from Supabase)", async () => {
    db.auth.signUp.mockResolvedValue({ data: { user: { id: IDS.trainee, identities: [{ id: "i" }] }, session: null }, error: null });

    const result = await signUpAction({
      role: "trainee",
      fullName: "Ana Trainee",
      username: "ana",
      email: "ana@example.test",
      password: "sup3rsecret",
      trainerId: IDS.trainer,
      captchaToken: "tok",
    });

    expect(findTrainerByCode).not.toHaveBeenCalled();
    expect(firstArg<SignUpArg>(db.auth.signUp).options.data).toEqual({
      role: "trainee",
      full_name: "Ana Trainee",
      username: "ana",
      trainer_id: IDS.trainer,
    });
    expect(alertTrainerOfSignup).toHaveBeenCalledWith(IDS.trainee);
    expect(result.ok).toBe(true);
  });

  it("resolves a trainer code to an id when no trainerId is given", async () => {
    vi.mocked(findTrainerByCode).mockResolvedValue({ id: IDS.trainer, full_name: "Alex", username: "alex_coach" });
    db.auth.signUp.mockResolvedValue({ data: { user: { id: IDS.trainee, identities: [{ id: "i" }] }, session: null }, error: null });

    await signUpAction({
      role: "trainee",
      fullName: "Ana Trainee",
      username: "ana",
      email: "ana@example.test",
      password: "sup3rsecret",
      trainerCode: "ABCD1234",
      captchaToken: "tok",
    });

    expect(firstArg<SignUpArg>(db.auth.signUp).options.data.trainer_id).toBe(IDS.trainer);
    expect(alertTrainerOfSignup).toHaveBeenCalledWith(IDS.trainee);
  });

  it("does NOT alert the trainer for a decoy user (identities: [])", async () => {
    db.auth.signUp.mockResolvedValue({ data: { user: { id: IDS.trainee, identities: [] }, session: null }, error: null });

    const result = await signUpAction({
      role: "trainee",
      fullName: "Ana Trainee",
      username: "ana",
      email: "ana@example.test",
      password: "sup3rsecret",
      trainerId: IDS.trainer,
      captchaToken: "tok",
    });

    expect(alertTrainerOfSignup).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, data: { needsEmailConfirmation: true, redirectTo: "/verify-email?email=ana%40example.test" } });
  });

  it("maps weak_password, over_email_send_rate_limit and other errors to their messages", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    db.auth.signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code: "weak_password", message: "x" } });
    expect(await signUpAction(signupInput)).toEqual({ ok: false, error: "Please choose a stronger password.", fieldErrors: undefined });

    db.auth.signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code: "over_email_send_rate_limit", message: "x" } });
    expect(await signUpAction(signupInput)).toEqual({ ok: false, error: "Too many emails sent. Please wait a minute and try again.", fieldErrors: undefined });

    db.auth.signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: "boom" } });
    expect(await signUpAction(signupInput)).toEqual({ ok: false, error: "We could not create the account. Please try again.", fieldErrors: undefined });

    expect(spy).toHaveBeenCalled();
  });

  it("returns fieldErrors for invalid input and never reaches Supabase", async () => {
    const result = await signUpAction({ role: "trainer", fullName: "", username: "ab", email: "nope", password: "short" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(Object.keys(result.fieldErrors ?? {}).length).toBeGreaterThan(0);
    expect(db.auth.signUp).not.toHaveBeenCalled();
  });
});

describe("logInAction", () => {
  const loginInput = { email: "alex@example.test", password: "sup3rsecret", captchaToken: "tok" };

  it("rate limits per IP and per email, then returns the role home", async () => {
    db.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: IDS.trainer }, session: {} }, error: null });
    db.queue("profiles", { data: { role: "trainer" } });

    const result = await logInAction(loginInput);

    expect(enforceRateLimit).toHaveBeenCalledWith("auth", "login:203.0.113.7");
    expect(enforceRateLimit).toHaveBeenCalledWith("auth", "login:alex@example.test");
    expect(result).toEqual({ ok: true, data: { redirectTo: "/trainer" } });
  });

  it("passes the captcha token through in 'supabase' mode", async () => {
    vi.stubEnv("CAPTCHA_MODE", "supabase");
    db.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: IDS.trainee }, session: {} }, error: null });
    db.queue("profiles", { data: { role: "trainee" } });

    await logInAction(loginInput);

    expect(verifyCaptcha).not.toHaveBeenCalled();
    expect(firstArg<SignInArg>(db.auth.signInWithPassword).options.captchaToken).toBe("tok");
  });

  it("gives email_not_confirmed its own message", async () => {
    db.auth.signInWithPassword.mockResolvedValue({ data: { user: null, session: null }, error: { code: "email_not_confirmed", message: "x" } });
    const result = await logInAction(loginInput);
    expect(result).toEqual({ ok: false, error: "Please verify your email first. Check your inbox for the link.", fieldErrors: undefined });
  });

  it("gives the same message for an unknown user and a wrong password", async () => {
    db.auth.signInWithPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: { code: "invalid_credentials", message: "x" } });
    expect(await logInAction(loginInput)).toEqual({ ok: false, error: "Email or password is incorrect.", fieldErrors: undefined });

    // no error object, but also no user
    db.auth.signInWithPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
    expect(await logInAction(loginInput)).toEqual({ ok: false, error: "Email or password is incorrect.", fieldErrors: undefined });
  });

  it("defaults to the trainee home when there is no profile row", async () => {
    db.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: IDS.trainee }, session: {} }, error: null });
    db.queue("profiles", { data: null });
    const result = await logInAction(loginInput);
    expect(result).toEqual({ ok: true, data: { redirectTo: "/trainee" } });
  });
});

describe("logOutAction", () => {
  it("signs out and redirects to /login", async () => {
    db.auth.signOut.mockResolvedValue({ error: null });
    await expect(logOutAction()).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") });
    expect(db.auth.signOut).toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledWith("/login");
  });
});

describe("requestPasswordResetAction", () => {
  it("always answers ok on success and rate limits per IP", async () => {
    db.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    const result = await requestPasswordResetAction({ email: "alex@example.test", captchaToken: "tok" });
    expect(enforceRateLimit).toHaveBeenCalledWith("auth", "reset:203.0.113.7");
    expect(result).toEqual({ ok: true, data: undefined });
  });

  it("answers ok even when Supabase returns an error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: { code: "x", message: "boom" } });
    const result = await requestPasswordResetAction({ email: "alex@example.test", captchaToken: "tok" });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(spy).toHaveBeenCalled();
  });

  it("logs the message when the Supabase error has no code", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    db.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: { message: "boom" } });
    const result = await requestPasswordResetAction({ email: "alex@example.test", captchaToken: "tok" });
    expect(result).toEqual({ ok: true, data: undefined });
    expect(spy).toHaveBeenCalledWith("[auth] reset request failed:", "boom");
  });

  it("returns fieldErrors for an invalid email (catch branch)", async () => {
    const result = await requestPasswordResetAction({ email: "not-an-email" });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("unreachable");
    expect(result.fieldErrors).toHaveProperty("email");
  });
});

describe("updatePasswordAction", () => {
  it("rejects when there is no signed-in user", async () => {
    db.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const result = await updatePasswordAction({ password: "sup3rsecret" });
    expect(result).toEqual({ ok: false, error: "The reset link has expired. Please request a new one.", fieldErrors: undefined });
    expect(enforceRateLimit).not.toHaveBeenCalled();
  });

  it("gives same_password its own message", async () => {
    db.auth.getUser.mockResolvedValue({ data: { user: { id: IDS.trainer } }, error: null });
    db.auth.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "same_password", message: "x" } });
    const result = await updatePasswordAction({ password: "sup3rsecret" });
    expect(enforceRateLimit).toHaveBeenCalledWith("auth", `password:${IDS.trainer}`);
    expect(result).toEqual({ ok: false, error: "Choose a new password.", fieldErrors: undefined });
  });

  it("maps any other update error to a generic message", async () => {
    db.auth.getUser.mockResolvedValue({ data: { user: { id: IDS.trainer } }, error: null });
    db.auth.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "weak_password", message: "x" } });
    const result = await updatePasswordAction({ password: "sup3rsecret" });
    expect(result).toEqual({ ok: false, error: "Could not update the password.", fieldErrors: undefined });
  });

  it("returns the role home on success", async () => {
    db.auth.getUser.mockResolvedValue({ data: { user: { id: IDS.trainer } }, error: null });
    db.auth.updateUser.mockResolvedValue({ data: { user: { id: IDS.trainer } }, error: null });
    db.queue("profiles", { data: { role: "trainer" } });
    const result = await updatePasswordAction({ password: "sup3rsecret" });
    expect(result).toEqual({ ok: true, data: { redirectTo: "/trainer" } });
  });

  it("defaults to the trainee home when there is no profile row", async () => {
    db.auth.getUser.mockResolvedValue({ data: { user: { id: IDS.trainee } }, error: null });
    db.auth.updateUser.mockResolvedValue({ data: { user: { id: IDS.trainee } }, error: null });
    db.queue("profiles", { data: null });
    const result = await updatePasswordAction({ password: "sup3rsecret" });
    expect(result).toEqual({ ok: true, data: { redirectTo: "/trainee" } });
  });
});

describe("searchTrainersAction / checkTrainerCodeAction", () => {
  it("searchTrainersAction rate limits on the directory and returns results", async () => {
    vi.mocked(searchTrainers).mockResolvedValue([{ id: IDS.trainer, full_name: "Alex", username: "alex_coach" } as never]);
    const result = await searchTrainersAction({ q: "alex" });
    expect(enforceRateLimit).toHaveBeenCalledWith("directory", "203.0.113.7");
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.data).toHaveLength(1);
  });

  it("checkTrainerCodeAction looks up a non-empty code", async () => {
    vi.mocked(findTrainerByCode).mockResolvedValue({ id: IDS.trainer, full_name: "Alex", username: "alex_coach" });
    const result = await checkTrainerCodeAction({ q: "ABCD1234" });
    expect(result).toEqual({ ok: true, data: { id: IDS.trainer, full_name: "Alex", username: "alex_coach" } });
    expect(findTrainerByCode).toHaveBeenCalledWith("ABCD1234");
  });

  it("checkTrainerCodeAction returns null for an empty code without a lookup", async () => {
    const result = await checkTrainerCodeAction({ q: "" });
    expect(result).toEqual({ ok: true, data: null });
    expect(findTrainerByCode).not.toHaveBeenCalled();
  });

  it("searchTrainersAction surfaces a service error (catch branch)", async () => {
    vi.mocked(searchTrainers).mockRejectedValue(new AppError(429, "Too many requests. Try again in 5 seconds."));
    const result = await searchTrainersAction({ q: "alex" });
    expect(result).toEqual({ ok: false, error: "Too many requests. Try again in 5 seconds.", fieldErrors: undefined });
  });

  it("checkTrainerCodeAction surfaces a service error (catch branch)", async () => {
    vi.mocked(findTrainerByCode).mockRejectedValue(new AppError(500, "Something went wrong. Please try again."));
    const result = await checkTrainerCodeAction({ q: "ABCD1234" });
    expect(result).toEqual({ ok: false, error: "Something went wrong. Please try again.", fieldErrors: undefined });
  });
});
