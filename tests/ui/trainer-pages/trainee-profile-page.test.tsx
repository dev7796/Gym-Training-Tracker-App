// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { IDS, makeActor, makeLink, makeProfile } from "../../helpers/fixtures";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (role?: string) => requirePageRole(role) }));

const notFound = vi.fn(() => {
  throw Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
vi.mock("next/navigation", () => ({ notFound }));

const getTraineeForTrainer = vi.fn();
vi.mock("@/lib/services/roster", () => ({ getTraineeForTrainer: (a: unknown, id: string) => getTraineeForTrainer(a, id) }));
const listMeasurements = vi.fn();
vi.mock("@/lib/services/measurements", () => ({ listMeasurements: (a: unknown, id: string) => listMeasurements(a, id) }));
const listBadges = vi.fn();
vi.mock("@/lib/services/badges", () => ({ listBadges: (a: unknown, id: string) => listBadges(a, id) }));
const listPlansFull = vi.fn();
vi.mock("@/lib/services/plans", () => ({ listPlansFull: (a: unknown, id: string) => listPlansFull(a, id) }));
const listSessions = vi.fn();
vi.mock("@/lib/services/sessions", () => ({ listSessions: (a: unknown, id: string) => listSessions(a, id) }));

vi.mock("@/components/trainer/trainee-workspace", () => ({
  TraineeWorkspace: (p: { traineeId: string; unitSystem: string; trainee: { full_name: string } }) => (
    <div>
      workspace trainee:{p.traineeId} unit:{p.unitSystem} name:{p.trainee.full_name}
    </div>
  ),
}));

const { default: TraineeProfilePage } = await import("@/app/trainer/trainees/[traineeId]/page");

const params = (traineeId: string) => Promise.resolve({ traineeId });

beforeEach(() => {
  requirePageRole.mockResolvedValue(makeActor({ profile: { unit_system: "imperial" } }));
  getTraineeForTrainer.mockResolvedValue({ link: makeLink(), trainee: makeProfile({ role: "trainee", full_name: "Ana Trainee" }), details: null });
  listMeasurements.mockResolvedValue([]);
  listBadges.mockResolvedValue([]);
  listPlansFull.mockResolvedValue([]);
  listSessions.mockResolvedValue([]);
});

describe("TraineeProfilePage", () => {
  it("calls notFound for a non-uuid id and loads nothing", async () => {
    await expect(TraineeProfilePage({ params: params("not-a-uuid") })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK/);
    expect(notFound).toHaveBeenCalled();
    expect(getTraineeForTrainer).not.toHaveBeenCalled();
  });

  it("renders the workspace with the trainer's unit system and the url id", async () => {
    render(await TraineeProfilePage({ params: params(IDS.trainee) }));
    expect(screen.getByText(/workspace trainee:/)).toHaveTextContent(`trainee:${IDS.trainee} unit:imperial name:Ana Trainee`);
    // Every data load uses the id from the URL.
    for (const fn of [getTraineeForTrainer, listMeasurements, listBadges, listPlansFull, listSessions]) {
      expect(fn).toHaveBeenCalledWith(expect.anything(), IDS.trainee);
    }
  });

  it("calls notFound when getTraineeForTrainer throws a 403", async () => {
    getTraineeForTrainer.mockRejectedValue(new AppError(403, "forbidden"));
    await expect(TraineeProfilePage({ params: params(IDS.trainee) })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK/);
    expect(notFound).toHaveBeenCalled();
  });

  it("calls notFound when getTraineeForTrainer throws a 404", async () => {
    getTraineeForTrainer.mockRejectedValue(new AppError(404, "gone"));
    await expect(TraineeProfilePage({ params: params(IDS.trainee) })).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK/);
    expect(notFound).toHaveBeenCalled();
  });

  it("bubbles a non-403/404 AppError", async () => {
    const boom = new AppError(500, "boom");
    getTraineeForTrainer.mockRejectedValue(boom);
    await expect(TraineeProfilePage({ params: params(IDS.trainee) })).rejects.toBe(boom);
    expect(notFound).not.toHaveBeenCalled();
  });
});
