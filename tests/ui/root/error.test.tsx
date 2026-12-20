// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const { default: ErrorPage } = await import("@/app/error");

describe("ErrorPage", () => {
  it("logs the error and retries with reset, showing the digest reference", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();
    const error = Object.assign(new Error("boom"), { digest: "abc123" });
    render(<ErrorPage error={error} reset={reset} />);

    expect(consoleError).toHaveBeenCalledWith(error);
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByText("Reference: abc123")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("omits the reference line when there is no digest", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<ErrorPage error={new Error("boom")} reset={vi.fn()} />);
    expect(screen.queryByText(/Reference:/)).not.toBeInTheDocument();
    consoleError.mockRestore();
  });
});
