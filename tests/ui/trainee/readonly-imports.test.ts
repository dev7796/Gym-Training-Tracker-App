import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The trainee area must stay read-only: the only server actions it may import
 * are requestTrainerAction and cancelTrainerRequestAction (join/leave a
 * trainer). Any other '@/actions/' import would let a trainee mutate coaching
 * data, which the design forbids.
 */
const ALLOWED = new Set(["requestTrainerAction", "cancelTrainerRequestAction"]);
const ROOT = path.resolve(import.meta.dirname, "../../..");

function sourceFiles(): string[] {
  return [
    ...globSync("src/components/trainee/**/*.{ts,tsx}", { cwd: ROOT }),
    ...globSync("src/app/trainee/**/*.{ts,tsx}", { cwd: ROOT }),
  ].map((p) => path.join(ROOT, p));
}

describe("trainee area is read-only", () => {
  it("finds trainee source files to scan", () => {
    expect(sourceFiles().length).toBeGreaterThan(10);
  });

  it("imports no server action other than the two join/leave actions", () => {
    const offenders: { file: string; names: string[] }[] = [];
    for (const file of sourceFiles()) {
      const text = readFileSync(file, "utf8");
      // Match: import { a, b } from "@/actions/...";
      const re = /import\s*\{([^}]*)\}\s*from\s*["']@\/actions\/[^"']+["']/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text)) !== null) {
        const names = match[1]
          .split(",")
          .map((n) => n.trim().split(/\s+as\s+/)[0].trim())
          .filter(Boolean);
        const bad = names.filter((n) => !ALLOWED.has(n));
        if (bad.length) offenders.push({ file: path.relative(ROOT, file), names: bad });
      }
    }
    expect(offenders).toEqual([]);
  });
});
