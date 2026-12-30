// When a finger brings the panel beside the map in, and when it does not (docs/rulebook.md R191).

import { describe, expect, it } from "vitest";
import { endsOpen, swipes } from "../../src/web/rulebook/sidePanel.ts";

describe("a swipe", () => {
  it("is known only after some way", () => {
    expect(swipes(false, -6, 2)).toBeNull();
  });
  it("goes left to bring the panel in and right to put it away", () => {
    expect(swipes(false, -20, 4)).toBe(true);
    expect(swipes(false, 20, 4)).toBe(false);
    expect(swipes(true, 20, 4)).toBe(true);
    expect(swipes(true, -20, 4)).toBe(false);
  });
  it("is not one that goes up or down", () => {
    expect(swipes(false, -12, 40)).toBe(false);
    expect(swipes(true, 12, -40)).toBe(false);
  });
});

describe("the finger lifted", () => {
  it("a quick one goes the way it went, however short", () => {
    expect(endsOpen(false, -30, -0.8, 390)).toBe(true);
    expect(endsOpen(true, 30, 0.8, 390)).toBe(false);
  });
  it("a slow one has to have gone a third of the way", () => {
    expect(endsOpen(false, -60, -0.1, 390)).toBe(false);
    expect(endsOpen(false, -200, -0.1, 390)).toBe(true);
    expect(endsOpen(true, 60, 0.1, 390)).toBe(true);
    expect(endsOpen(true, 200, 0.1, 390)).toBe(false);
  });
  it("one that turned back does not go on", () => {
    expect(endsOpen(false, -200, 0.8, 390)).toBe(false);
  });
});
