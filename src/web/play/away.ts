// Where the reader is in a story, measured from its newest words.
//
// The page follows the newest words while the reader is at them, and leaves the reader
// alone once they have scrolled up. From there on, a button at the bottom right goes back.
//
// Pure: three numbers in, an answer out.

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

/**
 * Whether the jump glides. Not while a reply is being written: the foot moves on while
 * the page glides, and it would stop short of where the words are by then. And not
 * across more than a few screens, which takes long enough to look stuck.
 */
export function glides(under: number, clientHeight: number, writing: boolean): boolean {
  return !writing && under <= clientHeight * 3;
}
