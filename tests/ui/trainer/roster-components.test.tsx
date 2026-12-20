// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RosterEntry } from "@/lib/types";
import { makeLink } from "../../helpers/fixtures";

const respondToLinkAction = vi.fn();
vi.mock("@/actions/roster", () => ({ respondToLinkAction: (input: unknown) => respondToLinkAction(input) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { RosterEmpty } = await import("@/components/trainer/roster-empty");
const { PendingRequests } = await import("@/components/trainer/pending-requests");
const { ActiveRoster } = await import("@/components/trainer/active-roster");

function entry(overrides: Partial<RosterEntry> & { id?: string; name?: string } = {}): RosterEntry {
  const { id = "e1", name = "Ana Trainee", ...rest } = overrides;
  return {
    link: makeLink({ id: `link-${id}`, trainee_id: id }),
    trainee: { id, full_name: name, username: name.toLowerCase().replace(/\s/g, ""), avatar_url: null, unit_system: "metric" },
    last_measured_at: "2026-12-01T12:00:00.000Z",
    days_since_measurement: 3,
    measurement_due: false,
    ...rest,
  };
}

beforeEach(() => {
  respondToLinkAction.mockResolvedValue({ ok: true, data: makeLink() });
});

describe("RosterEmpty", () => {
  it("shows and copies the invite code", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<RosterEmpty inviteCode="ABCD1234" username="alex_coach" />);

    expect(screen.getByText("ABCD1234")).toBeInTheDocument();
    expect(screen.getByText(/@alex_coach/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Copy code/ }));
    expect(writeText).toHaveBeenCalledWith("ABCD1234");
    expect(toast.success).toHaveBeenCalledWith("Invite code copied");
  });

  it("omits the code block when there is no invite code", () => {
    render(<RosterEmpty inviteCode={null} username="alex_coach" />);
    expect(screen.queryByRole("button", { name: /Copy code/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Account settings" })).toHaveAttribute("href", "/trainer/account");
  });
});

describe("PendingRequests", () => {
  it("Approve sends decision active, Decline sends declined", async () => {
    render(<PendingRequests entries={[entry({ id: "t1", name: "Ana Trainee" })]} />);

    await userEvent.click(screen.getByRole("button", { name: /Approve \/ Onboard/ }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalledWith({ linkId: "link-t1", decision: "active" }));

    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(respondToLinkAction).toHaveBeenCalledWith({ linkId: "link-t1", decision: "declined" }));
  });

  it("does not render a pending trainee as a link to a profile", () => {
    render(<PendingRequests entries={[entry({ id: "t1", name: "Ana Trainee" })]} />);
    expect(screen.getByText("Ana Trainee")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps each row's pending state independent", async () => {
    let finish: (v: unknown) => void = () => {};
    respondToLinkAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<PendingRequests entries={[entry({ id: "t1", name: "Ana One" }), entry({ id: "t2", name: "Bea Two" })]} />);

    const rows = screen.getAllByRole("listitem");
    await userEvent.click(within(rows[0]).getByRole("button", { name: /Approve \/ Onboard/ }));

    // First row shows working + disabled; second row stays enabled.
    expect(await within(rows[0]).findByRole("button", { name: /Working.../ })).toBeDisabled();
    expect(within(rows[1]).getByRole("button", { name: /Approve \/ Onboard/ })).toBeEnabled();
    finish({ ok: true, data: makeLink() });
  });
});

describe("ActiveRoster", () => {
  it("renders the empty state with no active trainees", () => {
    render(<ActiveRoster entries={[]} />);
    expect(screen.getByText("No active trainees yet")).toBeInTheDocument();
  });

  it("links each row to the trainee profile and styles the due chip", () => {
    render(
      <ActiveRoster
        entries={[
          entry({ id: "ok", name: "Fresh Fran", measurement_due: false, days_since_measurement: 2 }),
          entry({ id: "due", name: "Due Dana", measurement_due: true, days_since_measurement: 20 }),
          entry({ id: "none", name: "New Nate", measurement_due: false, last_measured_at: null }),
        ]}
      />,
    );
    expect(screen.getByRole("link", { name: /Fresh Fran/ })).toHaveAttribute("href", "/trainer/trainees/ok");

    const dueChip = screen.getByText("Measured 20 days ago");
    expect(dueChip).toHaveClass("bg-warning/15");
    const freshChip = screen.getByText("Measured 2 days ago");
    expect(freshChip).not.toHaveClass("bg-warning/15");
    expect(screen.getByText("No measurements yet")).toBeInTheDocument();
  });

  it("renders a row for a trainee that has an avatar url", () => {
    // Radix AvatarImage stays hidden until the image loads (never in jsdom); this
    // exercises the avatar_url branch and the row still renders.
    render(<ActiveRoster entries={[{ ...entry({ id: "pic", name: "Pic Pam" }), trainee: { id: "pic", full_name: "Pic Pam", username: "pic", avatar_url: "https://img.test/a.png", unit_system: "metric" } }]} />);
    expect(screen.getByRole("link", { name: /Pic Pam/ })).toHaveAttribute("href", "/trainer/trainees/pic");
  });

  it("hides the search box at six or fewer trainees", () => {
    render(<ActiveRoster entries={Array.from({ length: 6 }, (_, i) => entry({ id: `x${i}`, name: `Name ${i}` }))} />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("shows the search box past six trainees and filters by name", async () => {
    render(
      <ActiveRoster
        entries={[
          ...Array.from({ length: 6 }, (_, i) => entry({ id: `x${i}`, name: `Filler ${i}` })),
          entry({ id: "z", name: "Zelda Target" }),
        ]}
      />,
    );
    const box = screen.getByRole("searchbox", { name: /Search trainees by name/ });
    await userEvent.type(box, "zelda");
    expect(screen.getByRole("link", { name: /Zelda Target/ })).toBeInTheDocument();
    expect(screen.queryByText("Filler 0")).not.toBeInTheDocument();

    await userEvent.clear(box);
    await userEvent.type(box, "nobody");
    expect(screen.getByText(/No trainee matches/)).toBeInTheDocument();
  });
});
