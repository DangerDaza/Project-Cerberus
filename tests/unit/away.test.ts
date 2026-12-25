import { describe, expect, it } from "vitest";
import { below, glides, NEAR, offersJump, placeOf } from "../../src/web/play/away.ts";

describe("where the reader is in a story", () => {
  it("is at the newest words when the foot is in the window, and a little above it", () => {
    expect(placeOf(5000, 4200, 800)).toEqual({ away: false, far: false });
    expect(placeOf(5000, 4200 - (NEAR - 1), 800)).toEqual({ away: false, far: false });
  });

  it("is away once the foot is a line or two below, and far only past a whole screen", () => {
    expect(placeOf(5000, 4200 - NEAR, 800)).toEqual({ away: true, far: false });
    expect(placeOf(5000, 3400, 800)).toEqual({ away: true, far: false });
    expect(placeOf(5000, 3399, 800)).toEqual({ away: true, far: true });
    expect(placeOf(5000, 0, 800)).toEqual({ away: true, far: true });
  });

  it("is never far in a story shorter than the window, or before the window has a size", () => {
    expect(placeOf(600, 0, 800)).toEqual({ away: false, far: false });
    expect(placeOf(0, 0, 0)).toEqual({ away: false, far: false });
    // A window pulled past its foot, as a phone does, is still at the foot.
    expect(below(5000, 4300, 800)).toBe(0);
  });

  it("offers the jump for a line or two while a reply is written, and otherwise only from far up", () => {
    expect(offersJump({ away: false, far: false }, true)).toBe(false);
    expect(offersJump({ away: true, far: false }, true)).toBe(true);
    expect(offersJump({ away: true, far: false }, false)).toBe(false);
    expect(offersJump({ away: true, far: true }, false)).toBe(true);
  });

  it("glides only when nothing is being written and the way is short", () => {
    expect(glides(1000, 800, false)).toBe(true);
    expect(glides(2400, 800, false)).toBe(true);
    expect(glides(2401, 800, false)).toBe(false);
    expect(glides(100, 800, true)).toBe(false);
  });
});
