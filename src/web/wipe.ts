// The red that crosses the screen between one page and the next takes this
// long: first to cover the page being left, then to leave the page arrived at.
// Kept apart from the screens so that a test can read the same numbers.

export const WIPE_COVER_MS = 160;
export const WIPE_REVEAL_MS = 220;

/**
 * The slab of red, for a screen of one size. It comes in at the bottom left
 * corner and goes out at the top right one, so its two long edges lie the way
 * the other diagonal runs, from the top left corner to the bottom right. Lying
 * that way, its front edge first touches the screen at exactly the bottom left
 * corner and its back edge last touches it at exactly the top right corner,
 * whatever shape the screen is.
 */
export interface WipeSlab {
  /** How far the slab is turned from lying flat, in degrees, clockwise. */
  turn: number;
  /** Its length along the diagonal it lies on, in pixels. */
  long: number;
  /** Its thickness across that diagonal, in pixels: enough to cover the screen from corner to corner. */
  thick: number;
  /** How far it travels in each half, in pixels: from clear of the screen to covering it, then as far again. */
  reach: number;
}

/** A little more than the screen needs, so that no line of the page shows at a corner while the red covers it. */
const SPARE = 2;

export function wipeSlab(width: number, height: number): WipeSlab {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const diagonal = Math.hypot(w, h);
  // From the bottom left corner to the top right one, measured straight across the other diagonal.
  const across = (2 * w * h) / diagonal;
  const thick = across + 2 * SPARE;
  return {
    turn: (Math.atan2(h, w) * 180) / Math.PI,
    long: diagonal + 2 * SPARE,
    thick,
    reach: thick,
  };
}
