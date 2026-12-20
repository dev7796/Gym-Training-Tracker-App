// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

let resolvedTheme = "light";
const setTheme = vi.fn();
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme, setTheme }) }));

const { ThemeToggle } = await import("@/components/theme-toggle");

describe("ThemeToggle", () => {
  it("switches to dark when currently light", async () => {
    resolvedTheme = "light";
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: /Switch between light and dark/ }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("switches to light when currently dark", async () => {
    resolvedTheme = "dark";
    render(<ThemeToggle />);
    await userEvent.click(screen.getByRole("button", { name: /Switch between light and dark/ }));
    expect(setTheme).toHaveBeenCalledWith("light");
  });
});
