// Where the reader is in a story, measured from its newest words.
//
// The page follows the newest words while the reader is at them, and leaves the reader
// alone once they have scrolled up. From there on, a button at the bottom right goes back.
//
// Pure: numbers in, an answer out.

/** Closer to the foot than this, the reader is at the newest words and the page follows them. */
export const NEAR = 80;

/** How far below the window's foot the story still runs. Never less than nothing. */
export function below(scrollHeight: number, scrollTop: number, clientHeight: number): number {
  return Math.max(0, scrollHeight - scrollTop - clientHeight);
}

/** Not at the newest words: the page stops following them, and the button that goes back to them is there. */
export function isAway(scrollHeight: number, scrollTop: number, clientHeight: number): boolean {
  return below(scrollHeight, scrollTop, clientHeight) >= NEAR;
}

/** Where a page stands: how far down it is, and how far down it can go. */
export interface Spot {
  top: number;
  most: number;
}

export const spotOf = (el: { scrollHeight: number; scrollTop: number; clientHeight: number }): Spot => ({ top: el.scrollTop, most: el.scrollHeight - el.clientHeight });

/** As good as at the very foot. Browsers stop a fraction of a pixel short of it. */
const FOOT = 4;

/**
 * Whether the page goes on following the newest words after it was scrolled. Any
 * scroll up lets go of them at once, however small, or each new word would pull the
 * reader back down. Only the foot itself takes them up again. A page that moved up
 * because it became shorter was not scrolled by anybody.
 */
export function follows(was: boolean, before: Spot, now: Spot): boolean {
  if (now.top < before.top - 0.5 && now.most > before.most - 0.5) return false;
  return now.most - now.top <= FOOT || was;
}

/**
 * Whether the jump glides. Not while a reply is being written: the foot moves on while
 * the page glides, and it would stop short of where the words are by then. And not
 * across more than a few screens, which takes long enough to look stuck.
 */
export function glides(under: number, clientHeight: number, writing: boolean): boolean {
  return !writing && under <= clientHeight * 3;
}
