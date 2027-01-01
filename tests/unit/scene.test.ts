// The moving scene behind a story, as squares of colour.

import { expect, it } from "vitest";
import { DUNGEON, PACE, Painter, readSheet, SHEET, squareFor } from "../../src/web/scenes/scene.ts";

/** A sheet with something in every square of the place, and holes in what stands in front. */
function sheet(): Uint8Array {
  const rgba = new Uint8ClampedArray(SHEET * 512 * 4);
  for (let i = 0; i < SHEET * 512; i++) {
    const c = DUNGEON.colours[(i * 7) % DUNGEON.lit]!;
    const hole = i % SHEET >= DUNGEON.width && i % 3 === 0;
    rgba.set([c >> 16, (c >> 8) & 255, c & 255, hole ? 0 : 255], i * 4);
  }
  return readSheet(DUNGEON, rgba);
}

const known = new Set([...DUNGEON.colours, ...DUNGEON.eyeColours].map((c) => (0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0));

it("fills every square with a colour of the picture, whatever the window's shape", () => {
  const read = sheet();
  // A phone, a PC, a window wider than the picture, and one hardly there.
  for (const [w, h, gutter] of [[168, 335, 15], [386, 300, 65], [900, 384, 300], [20, 30, 0]] as const) {
    const painter = new Painter(DUNGEON, read, w, h, gutter);
    const into = new Uint32Array(w * h);
    for (let t = 0; t < 20; t += 2.3) {
      painter.paint(t, into);
      expect(into.every((c) => known.has(c))).toBe(true);
    }
  }
});

it("moves, and is the same at the same moment", () => {
  const painter = new Painter(DUNGEON, sheet(), 386, 300, 65);
  const at = (t: number): string => {
    const into = new Uint32Array(386 * 300);
    painter.paint(t, into);
    return into.join();
  };
  expect(at(3)).toBe(at(3));
  expect(at(3)).not.toBe(at(3 + 1 / PACE));
});

it("gives every square the same whole number of the screen's pixels, and reaches the foot of the window", () => {
  for (const [height, ratio] of [[900, 1], [1080, 1], [780, 3], [844, 3], [915, 2.625], [1440, 1.5]] as const) {
    const square = squareFor(height, DUNGEON, ratio);
    expect(square * ratio).toBeCloseTo(Math.round(square * ratio), 6);
    expect(square * DUNGEON.height).toBeGreaterThan(height * 0.98);
  }
});
