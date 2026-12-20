// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeBadge } from "../../helpers/fixtures";

const completeSessionAction = vi.fn();
vi.mock("@/actions/sessions", () => ({ completeSessionAction: (input: unknown) => completeSessionAction(input) }));
const celebrate = vi.fn();
vi.mock("@/components/badge-celebration", () => ({ useCelebrate: () => celebrate }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { FinishSession } = await import("@/components/session/finish-session");

beforeEach(() => {
  completeSessionAction.mockReset();
  completeSessionAction.mockResolvedValue({ ok: true, data: { session: {}, newBadges: [makeBadge()] } });
  router.push.mockReset();
  celebrate.mockReset();
});

describe("FinishSession", () => {
  it("prefills the notes field and finishes with them, celebrating and navigating", async () => {
    render(<FinishSession sessionId={IDS.session} traineeId={IDS.trainee} initialNotes="went well" />);
    expect(screen.getByLabelText("Session notes")).toHaveValue("went well");
    await userEvent.type(screen.getByLabelText("Session notes"), "!");

    await userEvent.click(screen.getByRole("button", { name: "Finish session" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Finish" }));

    await waitFor(() =>
      expect(completeSessionAction).toHaveBeenCalledWith({ sessionId: IDS.session, notes: "went well!" }),
    );
    expect(celebrate).toHaveBeenCalledWith([makeBadge()]);
    expect(router.push).toHaveBeenCalledWith(`/trainer/trainees/${IDS.trainee}`);
  });

  it("sends undefined notes when the field is empty", async () => {
    render(<FinishSession sessionId={IDS.session} traineeId={IDS.trainee} initialNotes={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Finish session" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Finish" }));

    await waitFor(() => expect(completeSessionAction).toHaveBeenCalledWith({ sessionId: IDS.session, notes: undefined }));
  });

  it("does not finish when the trainer keeps going", async () => {
    render(<FinishSession sessionId={IDS.session} traineeId={IDS.trainee} initialNotes={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Finish session" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep going" }));

    expect(completeSessionAction).not.toHaveBeenCalled();
  });

  it("does not navigate or celebrate when completing fails", async () => {
    completeSessionAction.mockResolvedValue({ ok: false, error: "nope" });
    render(<FinishSession sessionId={IDS.session} traineeId={IDS.trainee} initialNotes={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Finish session" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Finish" }));

    await waitFor(() => expect(completeSessionAction).toHaveBeenCalled());
    expect(celebrate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("shows a pending label while finishing", async () => {
    let finish: (value: unknown) => void = () => {};
    completeSessionAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<FinishSession sessionId={IDS.session} traineeId={IDS.trainee} initialNotes={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Finish session" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Finish" }));

    expect(await screen.findByRole("button", { name: "Finishing…" })).toBeDisabled();
    finish({ ok: true, data: { session: {}, newBadges: [] } });
    await waitFor(() => expect(router.push).toHaveBeenCalled());
  });
});
