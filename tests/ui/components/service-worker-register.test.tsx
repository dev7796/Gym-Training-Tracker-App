// @vitest-environment jsdom
import { render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { ServiceWorkerRegister } = await import("@/components/service-worker-register");

function setServiceWorker(value: { register: ReturnType<typeof vi.fn> } | undefined) {
  if (value === undefined) {
    Object.defineProperty(navigator, "serviceWorker", { value: undefined, configurable: true });
    // `"serviceWorker" in navigator` must be false, so remove the key entirely.
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
    return;
  }
  Object.defineProperty(navigator, "serviceWorker", { value, configurable: true });
}

afterEach(() => {
  vi.unstubAllEnvs();
  setServiceWorker(undefined);
  vi.restoreAllMocks();
});

describe("ServiceWorkerRegister", () => {
  it("does nothing outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    const register = vi.fn().mockResolvedValue(undefined);
    setServiceWorker({ register });
    render(<ServiceWorkerRegister />);
    expect(register).not.toHaveBeenCalled();
  });

  it("does nothing when the browser has no service worker support", () => {
    vi.stubEnv("NODE_ENV", "production");
    setServiceWorker(undefined);
    // Must not throw.
    expect(() => render(<ServiceWorkerRegister />)).not.toThrow();
  });

  it("registers /sw.js in production when service workers exist", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const register = vi.fn().mockResolvedValue(undefined);
    setServiceWorker({ register });
    render(<ServiceWorkerRegister />);
    await waitFor(() => expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/" }));
  });

  it("survives a failed registration", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const register = vi.fn().mockRejectedValue(new Error("boom"));
    setServiceWorker({ register });
    render(<ServiceWorkerRegister />);
    await waitFor(() => expect(warn).toHaveBeenCalledWith("Service worker registration failed", expect.any(Error)));
  });
});
