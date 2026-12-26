import { describe, expect, it } from "vitest";
import { below, glides, isAway, NEAR } from "../../src/web/play/away.ts";

describe("where the reader is in a story", () => {
  it("is at the newest words when the foot is in the window, and a little above it", () => {
    expect(isAway(5000, 4200, 800)).toBe(false);
    expect(isAway(5000, 4200 - (NEAR - 1), 800)).toBe(false);
  });

  it("is away once the foot is a line or two below", () => {
    expect(isAway(5000, 4200 - NEAR, 800)).toBe(true);
    expect(isAway(5000, 0, 800)).toBe(true);
  });

  it("is never away in a story shorter than the window, or before the window has a size", () => {
    expect(isAway(600, 0, 800)).toBe(false);
    expect(isAway(0, 0, 0)).toBe(false);
    // A window pulled past its foot, as a phone does, is still at the foot.
    expect(below(5000, 4300, 800)).toBe(0);
  });

  it("glides only when nothing is being written and the way is short", () => {
    expect(glides(1000, 800, false)).toBe(true);
    expect(glides(2400, 800, false)).toBe(true);
    expect(glides(2401, 800, false)).toBe(false);
    expect(glides(100, 800, true)).toBe(false);
  });
});
