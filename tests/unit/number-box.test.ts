import { describe, expect, it } from "vitest";
import { shownNumber, typedNumber } from "../../src/web/number.ts";

// A number box that is typed in: it can be emptied on the way to another
// number, and only a whole number inside its limits is handed on.

describe("a number box that is typed in", () => {
  it("an emptied box stays empty and hands nothing on", () => {
    expect(typedNumber("", 1, 12)).toEqual({ text: "", value: null });
    expect(typedNumber("  ", 0, 9)).toEqual({ text: "", value: null });
  });

  it("a whole number inside the limits is handed on as typed", () => {
    expect(typedNumber("3", 1, 12)).toEqual({ text: "3", value: 3 });
    expect(typedNumber("12", 1, 12)).toEqual({ text: "12", value: 12 });
    expect(typedNumber("0", 0, 9)).toEqual({ text: "0", value: 0 });
    // What was typed is left as typed, zeros in front and all.
    expect(typedNumber("05", 0, 9)).toEqual({ text: "05", value: 5 });
  });

  it("one above the highest is brought down to it at once", () => {
    expect(typedNumber("15", 1, 12)).toEqual({ text: "12", value: 12 });
    expect(typedNumber("999", 0, 9)).toEqual({ text: "9", value: 9 });
  });

  it("one below the lowest is left in the box and not handed on, since it may be the start of another", () => {
    expect(typedNumber("0", 1, 12)).toEqual({ text: "0", value: null });
    expect(typedNumber("1", 8, 15)).toEqual({ text: "1", value: null });
    expect(typedNumber("-", 1, 12)).toEqual({ text: "-", value: null });
    expect(typedNumber("-4", 0, 9)).toEqual({ text: "-4", value: null });
  });

  it("a part of a number is handed on as the nearest whole one", () => {
    expect(typedNumber("2.4", 1, 12)).toEqual({ text: "2.4", value: 2 });
    expect(typedNumber("2.5", 1, 12)).toEqual({ text: "2.5", value: 3 });
  });

  it("every whole number of a box's limits is handed on, and nothing outside them", () => {
    for (const [min, max] of [
      [1, 12],
      [0, 9],
      [1, 20],
      [0, 155_000],
    ] as const) {
      for (let n = min - 3; n <= Math.min(max + 3, min + 40); n += 1) {
        const got = typedNumber(String(n), min, max);
        if (n < min) expect(got.value).toBeNull();
        else if (n > max) expect(got).toEqual({ text: String(max), value: max });
        else expect(got).toEqual({ text: String(n), value: n });
      }
    }
  });

  it("another number from outside is shown; what is typed stays while it says that number", () => {
    expect(shownNumber("", 1)).toBe("1");
    expect(shownNumber("3", 3)).toBe("3");
    expect(shownNumber("03", 3)).toBe("03");
    expect(shownNumber("12", 8)).toBe("8");
    expect(shownNumber("0", 1)).toBe("1");
  });
});
