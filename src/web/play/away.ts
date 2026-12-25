// Where the reader is in a story, measured from its newest words.
//
// The page follows the newest words while the reader is at them, and leaves the reader
// alone once they have scrolled up. From further up than a screen, getting back is a long
// way by hand in a long story, so a word that jumps there is offered.
//
// Pure: three numbers in, an answer out.

/** Closer to the foot than this, the reader is at the newest words and the page follows them. */
export const NEAR = 80;

/** How far below the window's foot the story still runs. Never less than nothing. */
export function below(scrollHeight: number, scrollTop: number, clientHeight: number): number {
  return Math.max(0, scrollHeight - scrollTop - clientHeight);
}

export interface Place {
  /** Not at the newest words: the page stops following them. */
  away: boolean;
  /** More than a whole screen above the newest words. */
  far: boolean;
}

export function placeOf(scrollHeight: number, scrollTop: number, clientHeight: number): Place {
  const under = below(scrollHeight, scrollTop, clientHeight);
  return { away: under >= NEAR, far: clientHeight > 0 && under > clientHeight };
}

/** Whether the word that jumps to the newest words is offered. */
export function offersJump(place: Place, writing: boolean): boolean {
  // While a reply is being written, a line or two is enough to lose it. Otherwise only
  // from far enough up that the newest words are out of sight.
  return place.away && (writing || place.far);
}

/**
 * Whether the jump glides. Not while a reply is being written: the foot moves on while
 * the page glides, and it would stop short of where the words are by then. And not
 * across more than a few screens, which takes long enough to look stuck.
 */
export function glides(under: number, clientHeight: number, writing: boolean): boolean {
  return !writing && under <= clientHeight * 3;
}
