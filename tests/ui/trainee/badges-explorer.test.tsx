// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BadgesExplorer } from "@/components/trainee/badges-explorer";
import { makeBadge } from "../../helpers/fixtures";

describe("BadgesExplorer", () => {
  it("renders the empty state with no badges", () => {
    render(<BadgesExplorer badges={[]} />);
    expect(screen.getByText("No badges yet")).toBeInTheDocument();
  });

  it("shows per-type counts and filters when a type chip is clicked", async () => {
    const badges = [
      makeBadge({ id: "b1", type: "personal_record", title: "PR Bench" }),
      makeBadge({ id: "b2", type: "personal_record", title: "PR Squat" }),
      makeBadge({ id: "b3", type: "streak", title: "7-day streak" }),
    ];
    render(<BadgesExplorer badges={badges} />);

    expect(screen.getByRole("button", { name: "All (3)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Personal record (2)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Consistency streak (1)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Weight milestone (0)" })).toBeInTheDocument();

    // All badges shown initially.
    expect(screen.getByText("PR Bench")).toBeInTheDocument();
    expect(screen.getByText("7-day streak")).toBeInTheDocument();

    // Filter to personal records.
    await userEvent.click(screen.getByRole("button", { name: "Personal record (2)" }));
    expect(screen.getByRole("button", { name: "Personal record (2)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("PR Bench")).toBeInTheDocument();
    expect(screen.getByText("PR Squat")).toBeInTheDocument();
    expect(screen.queryByText("7-day streak")).not.toBeInTheDocument();
  });

  it("shows the per-type empty message when a selected type has none, then resets with All", async () => {
    const badges = [makeBadge({ id: "b1", type: "personal_record", title: "PR Bench" })];
    render(<BadgesExplorer badges={badges} />);
    await userEvent.click(screen.getByRole("button", { name: "Weight milestone (0)" }));
    expect(screen.getByText("No weight milestone badges yet.")).toBeInTheDocument();
    expect(screen.queryByText("PR Bench")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "All (1)" }));
    expect(screen.getByRole("button", { name: "All (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("PR Bench")).toBeInTheDocument();
  });
});
