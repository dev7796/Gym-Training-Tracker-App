// @vitest-environment jsdom
/**
 * Component test pattern (client component that calls a server action):
 *   1. mock the action module and anything that needs a real browser/server
 *   2. render, drive it like a user with userEvent
 *   3. assert on what is on screen and on what the action was called with
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeProfile } from "../../helpers/fixtures";

const updateProfileAction = vi.fn();
vi.mock("@/actions/account", () => ({ updateProfileAction: (input: unknown) => updateProfileAction(input) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { AccountForm } = await import("@/components/account-form");

beforeEach(() => {
  updateProfileAction.mockReset();
  updateProfileAction.mockResolvedValue({ ok: true, data: makeProfile() });
});

describe("AccountForm", () => {
  it("shows a trainer their invite code and copies it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<AccountForm profile={makeProfile({ invite_code: "ABCD1234" })} email="alex@example.test" />);

    expect(screen.getByText("ABCD1234")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /copy/i }));

    expect(writeText).toHaveBeenCalledWith("ABCD1234");
    expect(toast.success).toHaveBeenCalledWith("Invite code copied");
  });

  it("saves a trainer's profile with the directory fields", async () => {
    render(<AccountForm profile={makeProfile({ bio: "Hi", specialties: "Strength" })} email="alex@example.test" />);

    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.type(screen.getByLabelText("Name"), "Alex C");
    await userEvent.type(screen.getByLabelText("Specialties"), " & mobility");
    await userEvent.type(screen.getByLabelText("Bio"), " there");
    await userEvent.click(screen.getByRole("switch"));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateProfileAction).toHaveBeenCalledWith({
        fullName: "Alex C", unitSystem: "metric", bio: "Hi there", specialties: "Strength & mobility", isPublic: false,
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Account saved");
  });

  it("hides trainer-only fields from a trainee and sends only name and units", async () => {
    render(<AccountForm profile={makeProfile({ role: "trainee" })} email={null} />);

    expect(screen.queryByText("Your invite code")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Bio")).not.toBeInTheDocument();
    expect(screen.getByText(/Signed in as unknown/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(updateProfileAction).toHaveBeenCalledWith({ fullName: "Ana Trainee", unitSystem: "metric" }));
  });

  it("lets the user switch to imperial units", async () => {
    render(<AccountForm profile={makeProfile({ role: "trainee" })} email="ana@example.test" />);

    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Imperial (lb, in)" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(updateProfileAction).toHaveBeenCalledWith({ fullName: "Ana Trainee", unitSystem: "imperial" }));
  });

  it("shows field errors and an error toast when the server refuses", async () => {
    updateProfileAction.mockResolvedValue({
      ok: false, error: "Please check the highlighted fields.",
      fieldErrors: { fullName: ["Enter your name."], bio: ["Too long."], specialties: ["Too long."] },
    });
    render(<AccountForm profile={makeProfile()} email="alex@example.test" />);

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getAllByText("Too long.")).toHaveLength(2);
    expect(toast.error).toHaveBeenCalledWith("Please check the highlighted fields.");
  });

  it("shows a pending label while saving", async () => {
    let finish: (value: unknown) => void = () => {};
    updateProfileAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<AccountForm profile={makeProfile({ invite_code: null })} email="alex@example.test" />);

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("button", { name: "Saving..." })).toBeDisabled();

    finish({ ok: true, data: makeProfile() });
    expect(await screen.findByRole("button", { name: "Save changes" })).toBeEnabled();
  });
});
