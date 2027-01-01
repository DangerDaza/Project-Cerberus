// What Cerberus opens with, by the clock alone (src/web/opening/times.ts).

import { describe, expect, test } from "vitest";
import { BARKS, closeness, dogFrame, lightAt, TIMES } from "../../src/web/opening/times.ts";

describe("the opening at the gate", () => {
  test("begins in the dark, and his eyes come one head after another", () => {
    expect(lightAt(0)).toEqual({ eyes: [0, 0, 0], embers: 0, seam: 0, fires: [0, 0], gate: 0 });
    expect(lightAt(0.5).eyes).toEqual([1, 0, 0]);
    expect(lightAt(0.9).eyes).toEqual([1, 0, 1]);
    expect(lightAt(1.25).eyes).toEqual([1, 1, 1]);
  });

  test("the picture has drawn back by the time there is light to see it by", () => {
    expect(closeness(0)).toBe(2);
    expect(closeness(TIMES.fires[0]!)).toBe(1);
  });

  test("every moment has one of the forty frames, and each bark its own", () => {
    for (let t = 0; t < TIMES.done; t += 1 / 60) {
      const frame = dogFrame(t);
      expect(Number.isInteger(frame) && frame >= 0 && frame < 40, `at ${t}`).toBe(true);
    }
    expect(dogFrame(TIMES.left + 0.1)).toBeLessThan(6);
    expect(dogFrame(TIMES.right + 0.1)).toBeGreaterThanOrEqual(6);
    expect(dogFrame(TIMES.right + 0.1)).toBeLessThan(12);
    expect(dogFrame(TIMES.roar + 0.1)).toBeGreaterThanOrEqual(32);
  });

  test("the gate stays shut until the roar, and is open when the picture goes", () => {
    expect(lightAt(TIMES.roar - 0.01).gate).toBe(0);
    expect(lightAt(TIMES.melt).gate).toBeGreaterThan(0.95);
    expect(BARKS.map((b) => b.at)).toEqual([...BARKS.map((b) => b.at)].sort((a, b) => a - b));
    expect(TIMES.melt).toBeGreaterThan(TIMES.roar);
  });
});
