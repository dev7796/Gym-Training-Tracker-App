// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PickedTrainer } from "@/components/trainer-picker";
import type { PublicTrainer } from "@/lib/types";

const searchTrainersAction = vi.fn();
const checkTrainerCodeAction = vi.fn();
vi.mock("@/actions/auth", () => ({
  searchTrainersAction: (input: unknown) => searchTrainersAction(input),
  checkTrainerCodeAction: (input: unknown) => checkTrainerCodeAction(input),
}));

const { TrainerPicker } = await import("@/components/trainer-picker");

function makeTrainer(overrides: Partial<PublicTrainer> = {}): PublicTrainer {
  return { id: "t1", full_name: "Coach Alex", username: "coach_alex", bio: null, specialties: "Strength", avatar_url: null, ...overrides };
}

beforeEach(() => {
  searchTrainersAction.mockResolvedValue({ ok: true, data: [] });
  checkTrainerCodeAction.mockResolvedValue({ ok: true, data: null });
});

describe("TrainerPicker directory tab", () => {
  it("debounces the search and lists results (fake timers)", async () => {
    vi.useFakeTimers();
    try {
      searchTrainersAction.mockResolvedValue({ ok: true, data: [makeTrainer()] });
      render(<TrainerPicker value={null} onChange={vi.fn()} />);

      // The mount fires one debounced search for the empty query.
      await vi.advanceTimersByTimeAsync(300);
      expect(searchTrainersAction).toHaveBeenCalledWith({ q: "" });
      searchTrainersAction.mockClear();

      fireEvent.change(screen.getByLabelText(/Search trainers/), { target: { value: "alex" } });
      expect(searchTrainersAction).not.toHaveBeenCalled(); // still inside the 300 ms window
      await vi.advanceTimersByTimeAsync(300);

      expect(searchTrainersAction).toHaveBeenCalledWith({ q: "alex" });
      expect(screen.getByText("Coach Alex")).toBeInTheDocument();
      expect(screen.getByText(/· Strength/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("picks a trainer from the results and renders ones with and without specialties", async () => {
    const withSpecialties = makeTrainer();
    const withoutSpecialties = makeTrainer({ id: "t2", full_name: "Coach Bo", username: "bo", specialties: null });
    searchTrainersAction.mockResolvedValue({ ok: true, data: [withSpecialties, withoutSpecialties] });
    const onChange = vi.fn();
    render(<TrainerPicker value={null} onChange={onChange} />);

    expect(await screen.findByText(/· Strength/)).toBeInTheDocument();
    expect(screen.getByText("Coach Bo")).toBeInTheDocument(); // no specialties suffix, still renders
    await userEvent.click(screen.getByRole("button", { name: /Coach Alex/ }));
    expect(onChange).toHaveBeenCalledWith(withSpecialties);
  });

  it("drops a search result that resolves after the picker is unmounted", async () => {
    vi.useFakeTimers();
    try {
      let resolveSearch: (value: { ok: true; data: PublicTrainer[] }) => void = () => {};
      searchTrainersAction.mockReturnValue(new Promise((resolve) => (resolveSearch = resolve)));
      const onChange = vi.fn();
      const { unmount } = render(<TrainerPicker value={null} onChange={onChange} />);

      await vi.advanceTimersByTimeAsync(300); // the debounced search starts and awaits the pending promise
      expect(searchTrainersAction).toHaveBeenCalledTimes(1);
      unmount(); // cleanup flips the cancelled flag
      resolveSearch({ ok: true, data: [makeTrainer()] });
      await vi.advanceTimersByTimeAsync(0);

      expect(onChange).not.toHaveBeenCalled(); // the late result is ignored
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the search error text when the search fails", async () => {
    searchTrainersAction.mockResolvedValue({ ok: false, error: "Search is down" });
    render(<TrainerPicker value={null} onChange={vi.fn()} />);
    expect(await screen.findByText("Search is down")).toBeInTheDocument();
  });

  it("shows the empty text when nothing matches", async () => {
    searchTrainersAction.mockResolvedValue({ ok: true, data: [] });
    render(<TrainerPicker value={null} onChange={vi.fn()} />);
    expect(await screen.findByText(/No trainers found/)).toBeInTheDocument();
  });
});

describe("TrainerPicker code tab", () => {
  it("cannot check an empty code", async () => {
    render(<TrainerPicker value={null} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "I have a code" }));
    expect(screen.getByRole("button", { name: /Check/ })).toBeDisabled();
  });

  it("shows the not-found message for an unknown code", async () => {
    checkTrainerCodeAction.mockResolvedValue({ ok: true, data: null });
    render(<TrainerPicker value={null} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "I have a code" }));
    await userEvent.type(screen.getByLabelText(/Invite code or trainer username/), "NOPE");
    await userEvent.click(screen.getByRole("button", { name: /Check/ }));
    expect(await screen.findByText("No trainer matches that code or username.")).toBeInTheDocument();
  });

  it("shows the server error message for a code check", async () => {
    checkTrainerCodeAction.mockResolvedValue({ ok: false, error: "Rate limited" });
    render(<TrainerPicker value={null} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "I have a code" }));
    await userEvent.type(screen.getByLabelText(/Invite code or trainer username/), "ABCD");
    await userEvent.click(screen.getByRole("button", { name: /Check/ }));
    expect(await screen.findByText("Rate limited")).toBeInTheDocument();
  });

  it("selects a trainer found by code", async () => {
    const found = { id: "t9", full_name: "Coach Sam", username: "sam" };
    checkTrainerCodeAction.mockResolvedValue({ ok: true, data: found });
    const onChange = vi.fn();
    render(<TrainerPicker value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("tab", { name: "I have a code" }));
    await userEvent.type(screen.getByLabelText(/Invite code or trainer username/), "CODE");
    await userEvent.click(screen.getByRole("button", { name: /Check/ }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(found));
  });

  it("does nothing when Enter is pressed with an empty code", async () => {
    render(<TrainerPicker value={null} onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("tab", { name: "I have a code" }));
    const input = screen.getByLabelText(/Invite code or trainer username/);
    input.focus();
    await userEvent.keyboard("{Enter}");
    expect(checkTrainerCodeAction).not.toHaveBeenCalled();
  });

  it("submits the code with Enter", async () => {
    const found = { id: "t9", full_name: "Coach Sam", username: "sam" };
    checkTrainerCodeAction.mockResolvedValue({ ok: true, data: found });
    const onChange = vi.fn();
    render(<TrainerPicker value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("tab", { name: "I have a code" }));
    await userEvent.type(screen.getByLabelText(/Invite code or trainer username/), "CODE{Enter}");
    await waitFor(() => expect(checkTrainerCodeAction).toHaveBeenCalledWith({ q: "CODE" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(found));
  });
});

describe("TrainerPicker selected summary", () => {
  it("shows the summary and clears the selection with Change", async () => {
    const value: PickedTrainer = { id: "t1", full_name: "Coach Alex", username: "coach_alex" };
    const onChange = vi.fn();
    render(<TrainerPicker value={value} onChange={onChange} />);

    expect(screen.getByText("Coach Alex")).toBeInTheDocument();
    expect(screen.getByText(/will get your request/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Change/ }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
