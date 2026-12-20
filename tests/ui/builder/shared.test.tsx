// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  defaultDayTitle,
  FieldError,
  parseCues,
  parseMuscles,
  PICKER_CATEGORIES,
  WEEKDAYS,
} from "@/components/builder/shared";

describe("defaultDayTitle", () => {
  it("omits the weekday when it is undefined", () => {
    expect(defaultDayTitle(3)).toBe("Day 3");
  });

  it("omits the weekday when it is null", () => {
    expect(defaultDayTitle(3, null)).toBe("Day 3");
  });

  it("adds the weekday name when one is given", () => {
    expect(defaultDayTitle(3, 1)).toBe("Day 3 / Monday");
    expect(defaultDayTitle(1, 0)).toBe("Day 1 / Sunday");
  });
});

describe("parseMuscles", () => {
  it("splits on commas, trims, drops blanks and caps at 8", () => {
    expect(parseMuscles("Chest ,  Triceps , , Delts")).toEqual(["Chest", "Triceps", "Delts"]);
    expect(parseMuscles("a,b,c,d,e,f,g,h,i,j")).toHaveLength(8);
  });

  it("returns an empty array for blank text", () => {
    expect(parseMuscles("   ")).toEqual([]);
  });
});

describe("parseCues", () => {
  it("splits on newlines, trims, drops blank lines and caps at 6", () => {
    expect(parseCues("Brace\n  Pull  \n\nSqueeze")).toEqual(["Brace", "Pull", "Squeeze"]);
    expect(parseCues("1\n2\n3\n4\n5\n6\n7\n8")).toHaveLength(6);
  });
});

describe("constants", () => {
  it("lists the seven weekdays starting on Sunday", () => {
    expect(WEEKDAYS[0]).toBe("Sunday");
    expect(WEEKDAYS).toHaveLength(7);
  });

  it("lists the seven picker categories", () => {
    expect(PICKER_CATEGORIES).toEqual(["chest", "arms", "legs", "back", "shoulders", "core", "cardio"]);
  });
});

describe("FieldError", () => {
  it("shows the first message when there are messages", () => {
    render(<FieldError messages={["First problem", "ignored"]} />);
    expect(screen.getByText("First problem")).toBeInTheDocument();
    expect(screen.queryByText("ignored")).not.toBeInTheDocument();
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<FieldError messages={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when messages is undefined", () => {
    const { container } = render(<FieldError />);
    expect(container).toBeEmptyDOMElement();
  });
});
