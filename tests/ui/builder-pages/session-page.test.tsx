// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeActor, makeExercise, makeSession } from "../../helpers/fixtures";
import { AppError } from "@/lib/errors";
import type { SessionView } from "@/lib/services/sessions";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (...a: unknown[]) => requirePageRole(...a) }));
const getSessionView = vi.fn();
vi.mock("@/lib/services/sessions", () => ({ getSessionView: (...a: unknown[]) => getSessionView(...a) }));
const listExercises = vi.fn();
vi.mock("@/lib/services/exercises", () => ({ listExercises: (...a: unknown[]) => listExercises(...a) }));
const notFound = vi.fn(() => {
  throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
vi.mock("next/navigation", () => ({ notFound }));
const trackerProps = vi.fn();
vi.mock("@/components/session/session-tracker", () => ({
  SessionTracker: (props: Record<string, unknown>) => {
    trackerProps(props);
    return <div>tracker</div>;
  },
}));

const { default: SessionPage } = await import("@/app/trainer/sessions/[sessionId]/page");

function view(overrides: Partial<SessionView> = {}): SessionView {
  return {
    session: makeSession(),
    trainee: { id: IDS.trainee, full_name: "Ana Trainee", unit_system: "metric" },
    day: null,
    logs: [],
    exercises: {},
    history: {},
    ...overrides,
  };
}

beforeEach(() => {
  requirePageRole.mockReset().mockResolvedValue(makeActor());
  getSessionView.mockReset().mockResolvedValue(view());
  listExercises.mockReset().mockResolvedValue([makeExercise()]);
  trackerProps.mockReset();
  notFound.mockClear();
});

async function renderPage(sessionId: string) {
  return render(await SessionPage({ params: Promise.resolve({ sessionId }) }));
}

describe("SessionPage", () => {
  it("renders an in-progress session and passes props to the tracker", async () => {
    await renderPage(IDS.session);
    expect(screen.getByText("In progress")).toBeInTheDocument();
    expect(trackerProps).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: IDS.session, traineeId: IDS.trainee, completed: false, unitSystem: "metric" }),
    );
  });

  it("marks a completed session with a Completed badge", async () => {
    getSessionView.mockResolvedValue(view({ session: makeSession({ completed_at: "2026-12-20T13:00:00.000Z" }) }));
    await renderPage(IDS.session);
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(trackerProps).toHaveBeenCalledWith(expect.objectContaining({ completed: true }));
  });

  it("calls notFound for a non-uuid id and does not load the session", async () => {
    await expect(renderPage("not-a-uuid")).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(notFound).toHaveBeenCalled();
    expect(getSessionView).not.toHaveBeenCalled();
  });

  it("turns a 404 from the service into notFound", async () => {
    getSessionView.mockRejectedValue(new AppError(404, "gone"));
    await expect(renderPage(IDS.session)).rejects.toThrow(/NEXT_NOT_FOUND/);
    expect(notFound).toHaveBeenCalled();
  });

  it("lets other service errors bubble", async () => {
    const boom = new AppError(500, "boom");
    getSessionView.mockRejectedValue(boom);
    await expect(renderPage(IDS.session)).rejects.toBe(boom);
    expect(notFound).not.toHaveBeenCalled();
  });
});
