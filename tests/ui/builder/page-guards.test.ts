// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const notFound = vi.fn(() => {
  throw Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});
vi.mock("next/navigation", () => ({ notFound }));

const { orNotFound } = await import("@/components/builder/page-guards");

describe("orNotFound", () => {
  it("returns a resolved value untouched", async () => {
    await expect(orNotFound(Promise.resolve({ id: 7 }))).resolves.toEqual({ id: 7 });
    expect(notFound).not.toHaveBeenCalled();
  });

  it("turns a 403 AppError into notFound()", async () => {
    await expect(orNotFound(Promise.reject(new AppError(403, "no")))).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK/);
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("turns a 404 AppError into notFound()", async () => {
    await expect(orNotFound(Promise.reject(new AppError(404, "gone")))).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK/);
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("re-throws an AppError with another status", async () => {
    const error = new AppError(500, "boom");
    await expect(orNotFound(Promise.reject(error))).rejects.toBe(error);
    expect(notFound).not.toHaveBeenCalled();
  });

  it("re-throws a non-AppError", async () => {
    const error = new Error("plain");
    await expect(orNotFound(Promise.reject(error))).rejects.toBe(error);
    expect(notFound).not.toHaveBeenCalled();
  });
});
