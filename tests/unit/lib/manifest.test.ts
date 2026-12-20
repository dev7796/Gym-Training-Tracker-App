// Covers src/app/manifest.ts: the installable PWA manifest shape.
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

describe("manifest", () => {
  it("describes an installable standalone app starting at the dashboard", () => {
    const result = manifest();
    expect(result).toMatchObject({ name: "FitCoach", start_url: "/dashboard", display: "standalone", scope: "/" });
    expect(result.icons).toHaveLength(3);
    expect(result.icons?.map((icon) => icon.purpose)).toEqual(["any", "any", "maskable"]);
  });
});
