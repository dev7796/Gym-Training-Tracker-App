// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RosterEntry } from "@/lib/types";
import { makeActor, makeLink } from "../../helpers/fixtures";

const requirePageRole = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: (role?: string) => requirePageRole(role) }));
const listRoster = vi.fn();
vi.mock("@/lib/services/roster", () => ({ listRoster: (actor: unknown) => listRoster(actor) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// Stub the roster child components to isolate the page's own logic.
vi.mock("@/components/trainer/roster-empty", () => ({ RosterEmpty: (p: { inviteCode: string | null }) => <div>roster-empty code:{p.inviteCode ?? "none"}</div> }));
vi.mock("@/components/trainer/pending-requests", () => ({ PendingRequests: (p: { entries: unknown[] }) => <div>pending-requests:{p.entries.length}</div> }));
vi.mock("@/components/trainer/active-roster", () => ({ ActiveRoster: (p: { entries: unknown[] }) => <div>active-roster:{p.entries.length}</div> }));

const { default: TrainerRosterPage } = await import("@/app/trainer/page");

function activeEntry(id: string, name: string, due = false, days = 3): RosterEntry {
  return {
    link: makeLink({ id: `l-${id}`, trainee_id: id, status: "active" }),
    trainee: { id, full_name: name, username: name.toLowerCase(), avatar_url: null, unit_system: "metric" },
    last_measured_at: "2026-12-01T12:00:00.000Z",
    days_since_measurement: days,
    measurement_due: due,
  };
}
function pendingEntry(id: string): RosterEntry {
  return { ...activeEntry(id, `p${id}`), link: makeLink({ id: `l-${id}`, trainee_id: id, status: "pending" }) };
}

beforeEach(() => {
  requirePageRole.mockResolvedValue(makeActor({ profile: { invite_code: "ABCD1234", username: "alex_coach" } }));
});

describe("TrainerRosterPage", () => {
  it("guards the page as a trainer", async () => {
    listRoster.mockResolvedValue([]);
    render(await TrainerRosterPage());
    expect(requirePageRole).toHaveBeenCalledWith("trainer");
  });

  it("shows the invite code via the empty state when the roster is empty", async () => {
    listRoster.mockResolvedValue([]);
    render(await TrainerRosterPage());
    expect(screen.getByText("roster-empty code:ABCD1234")).toBeInTheDocument();
  });

  it("shows the three stat-tile counts", async () => {
    listRoster.mockResolvedValue([
      activeEntry("a1", "Ana", false),
      activeEntry("a2", "Bea", true, 20),
      pendingEntry("p1"),
    ]);
    render(await TrainerRosterPage());

    const activeTile = screen.getByText("Active trainees").closest("div")!.parentElement as HTMLElement;
    expect(within(activeTile).getByText("2")).toBeInTheDocument();
    const pendingTile = screen.getByText("Pending requests").closest("div")!.parentElement as HTMLElement;
    expect(within(pendingTile).getByText("1")).toBeInTheDocument();
    const dueTile = screen.getByText("Measurements due").closest("div")!.parentElement as HTMLElement;
    expect(within(dueTile).getByText("1")).toBeInTheDocument();

    expect(screen.getByText("pending-requests:1")).toBeInTheDocument();
    expect(screen.getByText("active-roster:2")).toBeInTheDocument();
  });

  it("lists each due trainee with a day count and a profile link, only when due", async () => {
    listRoster.mockResolvedValue([activeEntry("a1", "Ana", true, 20), activeEntry("a2", "Bea", false, 2)]);
    render(await TrainerRosterPage());

    const banner = screen.getByText("Check-ins due").closest("section")!;
    const link = within(banner).getByRole("link", { name: /Ana/ });
    expect(link).toHaveAttribute("href", "/trainer/trainees/a1");
    expect(within(banner).getByText("20 days since last check-in")).toBeInTheDocument();
    // Not-due trainee is not in the banner.
    expect(within(banner).queryByText(/Bea/)).not.toBeInTheDocument();
  });

  it("hides the check-ins-due banner and the pending section when neither applies", async () => {
    listRoster.mockResolvedValue([activeEntry("a1", "Ana", false)]);
    render(await TrainerRosterPage());
    expect(screen.queryByText("Check-ins due")).not.toBeInTheDocument();
    expect(screen.queryByText(/pending-requests:/)).not.toBeInTheDocument();
    expect(screen.getByText("active-roster:1")).toBeInTheDocument();
  });
});
