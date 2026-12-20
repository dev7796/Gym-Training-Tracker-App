// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CelebrationBadge } from "@/components/badge-celebration";

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { BadgeCelebrationProvider, useCelebrate } = await import("@/components/badge-celebration");

// useCelebrate must read the context from inside the provider, so nest the trigger.
function Trigger({ badges }: { badges: CelebrationBadge[] }) {
  const celebrate = useCelebrate();
  return (
    <button type="button" onClick={() => celebrate(badges)}>
      go
    </button>
  );
}

function renderWith(badges: CelebrationBadge[]) {
  return render(
    <BadgeCelebrationProvider>
      <Trigger badges={badges} />
    </BadgeCelebrationProvider>,
  );
}

describe("BadgeCelebrationProvider", () => {
  it("does nothing for an empty list", async () => {
    renderWith([]);
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("exposes a safe no-op celebrate outside any provider", async () => {
    function Bare() {
      const celebrate = useCelebrate();
      return (
        <button type="button" onClick={() => celebrate([{ type: "streak", title: "X", description: null }])}>
          bare
        </button>
      );
    }
    render(<Bare />);
    // The default celebrate is a no-op: no toast, no dialog, no throw.
    await userEvent.click(screen.getByRole("button", { name: "bare" }));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the dialog and a toast for one badge", async () => {
    renderWith([{ type: "personal_record", title: "New PR", description: "Lifted 65 kg" }]);
    await userEvent.click(screen.getByRole("button", { name: "go" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("New PR")).toBeInTheDocument();
    expect(within(dialog).getByText("Lifted 65 kg")).toBeInTheDocument();
    expect(within(dialog).getByText("Personal record")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Badge unlocked: New PR");
    expect(screen.getByRole("button", { name: "Nice!" })).toBeInTheDocument();
  });

  it("queues several badges and closes them one at a time", async () => {
    renderWith([
      { type: "personal_record", title: "First", description: "a" },
      { type: "streak", title: "Second", description: "b" },
    ]);
    await userEvent.click(screen.getByRole("button", { name: "go" }));

    expect(toast.success).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("First")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next (1 more)" }));

    expect(await screen.findByText("Second")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Nice!" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("falls back safely for an unknown badge type", async () => {
    renderWith([{ type: "mystery", title: "Odd one", description: "x" }]);
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    // badgeMeta falls back to the personal-record meta, so the label still renders.
    expect(await screen.findByText("Odd one")).toBeInTheDocument();
    expect(screen.getByText("Personal record")).toBeInTheDocument();
  });

  it("shows the default line when the description is null", async () => {
    renderWith([{ type: "streak", title: "Streak!", description: null }]);
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(await screen.findByText("Great work. Keep it going.")).toBeInTheDocument();
  });

  it("advances the queue when the dialog is dismissed with Escape", async () => {
    renderWith([{ type: "streak", title: "Streak!", description: "x" }]);
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // Radix calls onOpenChange(false) on Escape, which pops the current badge off the queue.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
