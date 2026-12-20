// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeActor } from "../../helpers/fixtures";
import type { UserRole } from "@/lib/types";

const requirePageRole = vi.fn();
const homeFor = vi.fn();
vi.mock("@/lib/auth", () => ({ requirePageRole: () => requirePageRole(), homeFor: (role: UserRole) => homeFor(role) }));
const redirect = vi.fn();
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

const { default: DashboardRedirect } = await import("@/app/dashboard/page");

beforeEach(() => {
  redirect.mockReset();
  homeFor.mockReset();
});

describe("DashboardRedirect", () => {
  it("sends a trainer to the trainer home", async () => {
    requirePageRole.mockResolvedValue(makeActor({ role: "trainer" }));
    homeFor.mockReturnValue("/trainer");
    await DashboardRedirect();
    expect(homeFor).toHaveBeenCalledWith("trainer");
    expect(redirect).toHaveBeenCalledWith("/trainer");
  });

  it("sends a trainee to the trainee home", async () => {
    requirePageRole.mockResolvedValue(makeActor({ role: "trainee" }));
    homeFor.mockReturnValue("/trainee");
    await DashboardRedirect();
    expect(homeFor).toHaveBeenCalledWith("trainee");
    expect(redirect).toHaveBeenCalledWith("/trainee");
  });
});
