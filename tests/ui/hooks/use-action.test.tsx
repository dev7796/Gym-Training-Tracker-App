// @vitest-environment jsdom
// Covers src/hooks/use-action.ts: pending flag, success toast + onSuccess + cleared errors,
// failure path (field errors, error toast), and the network-failure fallback.
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/types";

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { useAction } = await import("@/hooks/use-action");

beforeEach(() => {
  toast.success.mockReset();
  toast.error.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("useAction", () => {
  it("shows the success toast, calls onSuccess, and clears previous errors", async () => {
    const action = vi.fn(async (): Promise<ActionResult<{ id: string }>> => ({ ok: true, data: { id: "p1" } }));
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useAction(action, { success: "Saved", onSuccess }));

    let returned: ActionResult<{ id: string }> | undefined;
    await act(async () => {
      returned = await result.current.run({ name: "x" });
    });

    expect(returned).toEqual({ ok: true, data: { id: "p1" } });
    expect(action).toHaveBeenCalledWith({ name: "x" });
    expect(toast.success).toHaveBeenCalledWith("Saved");
    expect(onSuccess).toHaveBeenCalledWith({ id: "p1" });
    expect(result.current.fieldErrors).toEqual({});
    expect(result.current.error).toBeNull();
  });

  it("stays silent on success when no success message or onSuccess is given", async () => {
    const action = vi.fn(async (): Promise<ActionResult<number>> => ({ ok: true, data: 1 }));
    const { result } = renderHook(() => useAction(action));

    await act(async () => {
      await result.current.run(0);
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("records field errors and shows the error toast on a refusal", async () => {
    const action = vi.fn(
      async (): Promise<ActionResult<never>> => ({
        ok: false,
        error: "Please check the highlighted fields.",
        fieldErrors: { name: ["Enter a name."] },
      }),
    );
    const { result } = renderHook(() => useAction(action));

    await act(async () => {
      await result.current.run({});
    });

    expect(result.current.error).toBe("Please check the highlighted fields.");
    expect(result.current.fieldErrors).toEqual({ name: ["Enter a name."] });
    expect(toast.error).toHaveBeenCalledWith("Please check the highlighted fields.");
  });

  it("defaults fieldErrors to {} when a refusal carries none", async () => {
    const action = vi.fn(async (): Promise<ActionResult<never>> => ({ ok: false, error: "No." }));
    const { result } = renderHook(() => useAction(action));

    await act(async () => {
      await result.current.run({});
    });
    expect(result.current.fieldErrors).toEqual({});
    expect(result.current.error).toBe("No.");
  });

  it("falls back to a connection error when the action throws", async () => {
    const action = vi.fn(async () => {
      throw new Error("network");
    });
    const { result } = renderHook(() => useAction(action));

    let returned: ActionResult<unknown> | undefined;
    await act(async () => {
      returned = await result.current.run({});
    });

    expect(returned).toEqual({ ok: false, error: "Could not reach the server. Check your connection." });
    expect(toast.error).toHaveBeenCalledWith("Could not reach the server. Check your connection.");
  });

  it("raises and lowers the pending flag around the call", async () => {
    let finish: (value: ActionResult<number>) => void = () => {};
    const action = vi.fn(() => new Promise<ActionResult<number>>((resolve) => (finish = resolve)));
    const { result } = renderHook(() => useAction(action));

    let runPromise: Promise<unknown>;
    act(() => {
      runPromise = result.current.run(1);
    });
    await waitFor(() => expect(result.current.pending).toBe(true));

    await act(async () => {
      finish({ ok: true, data: 1 });
      await runPromise;
    });
    expect(result.current.pending).toBe(false);
  });
});
