import { describe, expect, it } from "vitest";
import * as trainerTypes from "@/components/trainer/types";

/**
 * types.ts is a type-only module (the SessionSummary interface). This loads it
 * at runtime so coverage sees the module; it has no executable members.
 */
describe("trainer/types module", () => {
  it("loads as an (empty) runtime module", () => {
    expect(Object.keys(trainerTypes)).toEqual([]);
  });
});
