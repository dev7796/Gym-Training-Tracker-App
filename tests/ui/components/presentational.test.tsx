// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { Dumbbell } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import { makeBadge } from "../../helpers/fixtures";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const { BadgeCard, BadgeGrid } = await import("@/components/badge-card");
const { EmptyState } = await import("@/components/empty-state");
const { PageHeader } = await import("@/components/page-header");

describe("BadgeCard", () => {
  it("shows the title, description, label and date", () => {
    render(
      <BadgeCard badge={{ type: "personal_record", title: "New PR", description: "Lifted 65 kg", awarded_at: "2026-12-20T12:00:00Z" }} />,
    );
    expect(screen.getByText("New PR")).toBeInTheDocument();
    expect(screen.getByText("Lifted 65 kg")).toBeInTheDocument();
    expect(screen.getByText(/Personal record · Dec 20, 2026/)).toBeInTheDocument();
  });

  it("omits the description paragraph when there is none", () => {
    render(<BadgeCard badge={{ type: "streak", title: "Streak", description: null, awarded_at: "2026-12-20T12:00:00Z" }} />);
    expect(screen.getByText("Streak")).toBeInTheDocument();
    expect(screen.getByText(/Consistency streak/)).toBeInTheDocument();
    expect(screen.queryByText("Lifted 65 kg")).not.toBeInTheDocument();
  });
});

describe("BadgeGrid", () => {
  it("renders one card per badge", () => {
    render(<BadgeGrid badges={[makeBadge({ id: "b1", title: "First" }), makeBadge({ id: "b2", title: "Second" })]} />);
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.getByText("Second")).toBeInTheDocument();
  });
});

describe("EmptyState", () => {
  it("shows the title and, when given, the description and children", () => {
    render(
      <EmptyState icon={Dumbbell} title="Nothing here" description="Add your first item">
        <button type="button">Add</button>
      </EmptyState>,
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("Add your first item")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("omits the description and children when not given", () => {
    render(<EmptyState icon={Dumbbell} title="Empty" />);
    expect(screen.getByText("Empty")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("PageHeader", () => {
  it("renders the title, description, back link and children", () => {
    render(
      <PageHeader title="Roster" description="Your clients" back={{ href: "/trainer", label: "Back to roster" }}>
        <button type="button">New</button>
      </PageHeader>,
    );
    expect(screen.getByRole("heading", { name: "Roster" })).toBeInTheDocument();
    expect(screen.getByText("Your clients")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to roster/ })).toHaveAttribute("href", "/trainer");
    expect(screen.getByRole("button", { name: "New" })).toBeInTheDocument();
  });

  it("omits the back link, description and children when not given", () => {
    render(<PageHeader title="Only title" />);
    expect(screen.getByRole("heading", { name: "Only title" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
