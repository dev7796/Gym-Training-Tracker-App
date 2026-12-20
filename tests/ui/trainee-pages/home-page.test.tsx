// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeBadge, makeDay, makeExercise, makeLink, makeMeasurement, makePlan, makeWorkoutExercise } from "../../helpers/fixtures";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (role?: string) => requirePageRole(role) }));
const getMyTrainer = vi.fn();
vi.mock("@/lib/services/roster", () => ({ getMyTrainer: (a: unknown) => getMyTrainer(a) }));
const listPublishedPlans = vi.fn();
vi.mock("@/lib/services/plans", () => ({ listPublishedPlans: (a: unknown, id: string) => listPublishedPlans(a, id) }));
const listMeasurements = vi.fn();
vi.mock("@/lib/services/measurements", () => ({ listMeasurements: (a: unknown, id: string) => listMeasurements(a, id) }));
const listBadges = vi.fn();
vi.mock("@/lib/services/badges", () => ({ listBadges: (a: unknown, id: string, limit?: number) => listBadges(a, id, limit) }));
const getExerciseHistory = vi.fn();
vi.mock("@/lib/services/sessions", () => ({ getExerciseHistory: (a: unknown, id: string, ids: string[]) => getExerciseHistory(a, id, ids) }));

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/trainee/trainer-request-card", () => ({ TrainerRequestCard: (p: { title: string }) => <div>request-card:{p.title}</div> }));
vi.mock("@/components/trainee/cancel-request-button", () => ({ CancelRequestButton: () => <div>cancel-button</div> }));
vi.mock("@/components/trainee/check-in-notice", () => ({ CheckInNotice: () => <div>check-in-notice</div> }));
vi.mock("@/components/trainee/plan-card", () => ({ PlanCard: (p: { plan: { title: string } }) => <div>plan-card:{p.plan.title}</div> }));
vi.mock("@/components/trainee/trainer-card", () => ({ TrainerCard: (p: { trainer: { full_name: string } }) => <div>trainer-card:{p.trainer.full_name}</div> }));
vi.mock("@/components/badge-card", () => ({ BadgeCard: (p: { badge: { title: string } }) => <div>badge-card:{p.badge.title}</div> }));

const { default: TraineeHomePage } = await import("@/app/trainee/page");

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  requirePageRole.mockResolvedValue(makeActor({ role: "trainee" }));
  getMyTrainer.mockResolvedValue(null);
  listPublishedPlans.mockResolvedValue([]);
  listMeasurements.mockResolvedValue([]);
  listBadges.mockResolvedValue([]);
  getExerciseHistory.mockResolvedValue({});
});
afterEach(() => vi.useRealTimers());

describe("TraineeHomePage link states", () => {
  it("none: shows the request card and loads no plans", async () => {
    getMyTrainer.mockResolvedValue(null);
    render(await TraineeHomePage());
    expect(requirePageRole).toHaveBeenCalledWith("trainee");
    expect(screen.getByText("request-card:Pick your trainer")).toBeInTheDocument();
    expect(listPublishedPlans).not.toHaveBeenCalled();
  });

  it("pending: shows waiting text with the trainer name and a cancel button", async () => {
    getMyTrainer.mockResolvedValue({ link: makeLink({ status: "pending" }), trainer: { full_name: "Coach Zed", username: "zed" } });
    render(await TraineeHomePage());
    expect(screen.getByText(/Waiting for Coach Zed to approve/)).toBeInTheDocument();
    expect(screen.getByText("cancel-button")).toBeInTheDocument();
  });

  it("declined: shows the message and the request card", async () => {
    getMyTrainer.mockResolvedValue({ link: makeLink({ status: "declined" }), trainer: { full_name: "Coach Zed", username: "zed" } });
    render(await TraineeHomePage());
    expect(screen.getByText(/Coach Zed could not take you on/)).toBeInTheDocument();
    expect(screen.getByText("request-card:Choose another trainer")).toBeInTheDocument();
  });

  it("archived: shows 'Coaching ended' and no request card", async () => {
    getMyTrainer.mockResolvedValue({ link: makeLink({ status: "archived" }), trainer: { full_name: "Coach Zed", username: "zed" } });
    render(await TraineeHomePage());
    expect(screen.getByText("Coaching ended")).toBeInTheDocument();
    expect(screen.queryByText(/request-card:/)).not.toBeInTheDocument();
  });

  it("falls back to 'your trainer' when the trainer record is missing", async () => {
    getMyTrainer.mockResolvedValue({ link: makeLink({ status: "pending" }), trainer: null });
    render(await TraineeHomePage());
    expect(screen.getByText(/Waiting for your trainer to approve/)).toBeInTheDocument();
  });
});

describe("TraineeHomePage active state", () => {
  function activeTrainer() {
    return { link: makeLink({ status: "active" }), trainer: { full_name: "Coach Zed", username: "zed" } };
  }

  it("shows trainer card, plans and recent badges, using actor.userId for every load", async () => {
    getMyTrainer.mockResolvedValue(activeTrainer());
    const plan = { ...makePlan({ title: "Strength" }), days: [{ ...makeDay(), exercises: [{ ...makeWorkoutExercise({ exercise_id: "ex-9" }), exercise: makeExercise({ id: "ex-9" }) }] }] };
    listPublishedPlans.mockResolvedValue([plan]);
    listMeasurements.mockResolvedValue([makeMeasurement({ measured_at: "2026-12-18T12:00:00.000Z" })]);
    listBadges.mockResolvedValue([makeBadge({ title: "PR Bench" })]);

    render(await TraineeHomePage());

    expect(screen.getByText("trainer-card:Coach Zed")).toBeInTheDocument();
    expect(screen.getByText("plan-card:Strength")).toBeInTheDocument();
    expect(screen.getByText("badge-card:PR Bench")).toBeInTheDocument();
    // Recent check-in (2 days ago) -> no notice.
    expect(screen.queryByText("check-in-notice")).not.toBeInTheDocument();

    expect(listPublishedPlans).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
    expect(listMeasurements).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
    expect(listBadges).toHaveBeenCalledWith(expect.anything(), IDS.trainee, 3);
    expect(getExerciseHistory).toHaveBeenCalledWith(expect.anything(), IDS.trainee, ["ex-9"]);
  });

  it("shows the check-in notice when there is no measurement, plus both empty states", async () => {
    getMyTrainer.mockResolvedValue(activeTrainer());
    listPublishedPlans.mockResolvedValue([]);
    listMeasurements.mockResolvedValue([]);
    listBadges.mockResolvedValue([]);

    render(await TraineeHomePage());
    expect(screen.getByText("check-in-notice")).toBeInTheDocument();
    expect(screen.getByText("No plan shared yet")).toBeInTheDocument();
    expect(screen.getByText(/No badges yet. Keep training./)).toBeInTheDocument();
    expect(getExerciseHistory).toHaveBeenCalledWith(expect.anything(), IDS.trainee, []);
  });

  it("omits the trainer card when the active link has no trainer record", async () => {
    getMyTrainer.mockResolvedValue({ link: makeLink({ status: "active" }), trainer: null });
    render(await TraineeHomePage());
    expect(screen.queryByText(/trainer-card:/)).not.toBeInTheDocument();
    // Still renders the active content (plans section).
    expect(screen.getByText("Your plans")).toBeInTheDocument();
  });

  it("shows the check-in notice when the last measurement is 14+ days old", async () => {
    getMyTrainer.mockResolvedValue(activeTrainer());
    listMeasurements.mockResolvedValue([makeMeasurement({ measured_at: "2026-11-01T12:00:00.000Z" })]);
    render(await TraineeHomePage());
    expect(screen.getByText("check-in-notice")).toBeInTheDocument();
  });
});
