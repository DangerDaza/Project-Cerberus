import { describe, expect, test } from "vitest";
import { wipeSlab, type WipeSlab } from "../../src/web/wipe.ts";

// The stylesheet puts the slab's middle on the screen's middle, turns it
// clockwise by `turn`, then moves it by some distance across its own length.
// These sums do the same, so that the slab's size can be checked for any
// screen without opening one. That the stylesheet really moves it this way is
// checked in a browser, in tests/e2e/11-rows-and-wipe.

/** Whether the red is over one point of a screen, with the slab moved this far (more is nearer the bottom left). */
function red(slab: WipeSlab, w: number, h: number, moved: number, x: number, y: number): boolean {
  const a = (slab.turn * Math.PI) / 180;
  const dx = x - w / 2;
  const dy = y - h / 2;
  const along = dx * Math.cos(a) + dy * Math.sin(a);
  const across = -dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(along) <= slab.long / 2 && Math.abs(across - moved) <= slab.thick / 2;
}

const SCREENS: [name: string, w: number, h: number][] = [
  ["a wide screen", 1440, 900],
  ["a very wide screen", 3440, 1440],
  ["a square window", 900, 900],
  ["a phone held upright", 390, 844],
  ["a phone on its side", 844, 390],
  ["a sliver of a window", 300, 1200],
];

describe("the slab of the red wipe", () => {
  for (const [name, w, h] of SCREENS) {
    const slab = wipeSlab(w, h);
    const corners = { bottomLeft: [0, h], topLeft: [0, 0], bottomRight: [w, h], topRight: [w, 0] } as const;
    const over = (moved: number, at: readonly [number, number]): boolean => red(slab, w, h, moved, at[0], at[1]);

    test(`on ${name}, it covers every point of the screen when it is in the middle`, () => {
      for (let x = 0; x <= w; x += w / 12) {
        for (let y = 0; y <= h; y += h / 12) expect(red(slab, w, h, 0, x, y)).toBe(true);
      }
    });

    test(`on ${name}, it is clear of the screen before it comes in and after it has gone out`, () => {
      for (const at of Object.values(corners)) {
        expect(over(slab.reach, at)).toBe(false);
        expect(over(-slab.reach, at)).toBe(false);
      }
    });

    test(`on ${name}, it comes in at the bottom left corner and reaches the top right one last`, () => {
      const reached: Record<string, number> = {};
      for (let step = 0; step <= 1000; step++) {
        const moved = slab.reach * (1 - step / 1000);
        for (const [corner, at] of Object.entries(corners)) {
          if (reached[corner] === undefined && over(moved, at)) reached[corner] = step;
        }
      }
      // The bottom left is under the red almost at once, the top right only at the very end,
      expect(reached.bottomLeft).toBeLessThan(20);
      expect(reached.topRight).toBeGreaterThan(980);
      // and the other two corners at the same moment, halfway (to within one step of the thousand).
      expect(Math.abs(reached.topLeft! - reached.bottomRight!)).toBeLessThanOrEqual(1);
      expect(Math.abs(reached.topLeft! - 500)).toBeLessThan(10);
    });

    test(`on ${name}, it leaves the bottom left corner first and the top right one last`, () => {
      const left: Record<string, number> = {};
      for (let step = 0; step <= 1000; step++) {
        const moved = -slab.reach * (step / 1000);
        for (const [corner, at] of Object.entries(corners)) {
          if (left[corner] === undefined && !over(moved, at)) left[corner] = step;
        }
      }
      expect(left.bottomLeft).toBeLessThan(20);
      expect(left.topRight).toBeGreaterThan(980);
      expect(Math.abs(left.topLeft! - left.bottomRight!)).toBeLessThanOrEqual(1);
      expect(Math.abs(left.topLeft! - 500)).toBeLessThan(10);
    });
  }

  test("a screen of no size at all still gives a slab that can be drawn", () => {
    const slab = wipeSlab(0, 0);
    for (const n of [slab.turn, slab.long, slab.thick, slab.reach]) expect(Number.isFinite(n)).toBe(true);
    expect(slab.thick).toBeGreaterThan(0);
  });
});
