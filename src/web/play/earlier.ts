// A long story is drawn from its newest part. What came before waits behind
// "Show earlier", so the page keeps only as many rows as a sitting needs:
// a story of a thousand replies opens and takes a typed letter as quickly as
// a story of fifty.

/** How many of the newest lines are drawn when a story opens, and how many more "Show earlier" brings. */
export const NEWEST = 100;

/** Fewer than this left over are not worth a row that says so. They are drawn as well. */
export const SPARE = 20;

/** How many lines, counted from the start, are left undrawn when a story of this length opens. */
export function heldAtOpen(total: number): number {
  const over = total - NEWEST;
  return over >= SPARE ? over : 0;
}

/** How many are still left undrawn once "Show earlier" has been pressed. */
export function heldAfterMore(held: number): number {
  const left = held - NEWEST;
  return left >= SPARE ? left : 0;
}

/**
 * Where drawing starts. What is held stays held while the story grows, so
 * nothing above the reader moves. Only when so much has been undone that
 * hardly a row is left is it counted again from the story's new end.
 */
export function firstDrawn(total: number, held: number): number {
  if (held <= 0) return 0;
  return total - held >= SPARE ? held : heldAtOpen(total);
}

/** How many lines are read before a line that was looked for, so that it is not the very first thing drawn. */
export const LEAD = 6;

/**
 * How many of a story's first lines are held back when it opens at a line that
 * was looked for, which may be far above its newest hundred. Never more than
 * it would hold back anyway, and never so few that showing them all is as cheap.
 */
export function heldToShow(total: number, at: number): number {
  const before = Math.max(0, at - LEAD);
  return before >= SPARE ? Math.min(before, heldAtOpen(total)) : 0;
}
