// Finding a quote in a piece of story text. No AI and no database: the same
// input always gives the same answer. The notes use it to check that a quote is
// really there, and a screen uses it to find where.

/** Text made comparable: straight quotes, single spaces, lower case, no emphasis marks. */
export function flatten(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[*_]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** A stretch of a text: from `start` up to, not including, `end`. */
export interface Span {
  start: number;
  end: number;
}

const trimEnds = (s: string): string => s.replace(/^[\s"'([\]).,;:!?-]+|[\s"'([\]).,;:!?-]+$/g, "");

/**
 * Where `quote` is in a text that `flatten` has already been through, or null
 * if it is not there. One stretch for a quote found whole, and one for each
 * piece of a quote that skips the middle with "...".
 */
function findIn(hay: string, quote: string): Span[] | null {
  const whole = trimEnds(flatten(quote));
  if (whole.split(" ").filter(Boolean).length < 2) return null;
  const all = hay.indexOf(whole);
  if (all >= 0) return [{ start: all, end: all + whole.length }];
  const pieces = whole.split("...").map(trimEnds).filter(Boolean);
  if (pieces.length < 2) return null;
  const found: Span[] = [];
  let from = 0;
  for (const piece of pieces) {
    if (piece.split(" ").length < 2) return null;
    const at = hay.indexOf(piece, from);
    if (at < 0) return null;
    from = at + piece.length;
    found.push({ start: at, end: from });
  }
  return found;
}

/**
 * Whether `quote` is really in `text`. Spacing, the style of quote marks, capitals
 * and marks at either end are forgiven. A quote that skips the middle with "..." is
 * accepted when every piece is there, in order. Anything shorter than two words is
 * refused, because it would be found in almost any message.
 */
export function containsQuote(text: string, quote: string): boolean {
  return findIn(flatten(text), quote) !== null;
}

/** `flatten`, with a note of which stretch of the text each letter of the result came from. */
function follow(text: string): { flat: string; from: Span[] } {
  let flat = "";
  const from: Span[] = [];
  // A letter and the marks that sit on it are made comparable together, as `flatten` does it.
  for (const unit of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const span = { start: unit.index, end: unit.index + unit[0].length };
    const made = unit[0]
      .normalize("NFKC")
      .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
      .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
      .replace(/[\u2013\u2014\u2212]/g, "-")
      .replace(/\u2026/g, "...")
      .replace(/[*_]/g, "")
      .toLowerCase();
    for (let i = 0; i < made.length; i++) {
      const space = /\s/.test(made[i]!);
      if (space && (flat === "" || flat.endsWith(" "))) continue;
      flat += space ? " " : made[i];
      from.push(span);
    }
  }
  if (flat.endsWith(" ")) {
    flat = flat.slice(0, -1);
    from.pop();
  }
  return { flat, from };
}

/**
 * Where in `text` a quote is: the stretches of the text itself, in order. It
 * finds what `containsQuote` accepts, by the same rules, and the first place
 * when there are several. The marks forgiven at either end of a quote are not
 * part of a stretch. Null when the quote is not there. Null too for the rare
 * text that cannot be followed letter by letter, so that it never finds what
 * `containsQuote` would refuse.
 */
export function locateQuote(text: string, quote: string): Span[] | null {
  const { flat, from } = follow(text);
  if (flat !== flatten(text)) return null;
  const found = findIn(flat, quote);
  if (!found) return null;
  return found.map((f) => ({ start: from[f.start]!.start, end: from[f.end - 1]!.end }));
}
