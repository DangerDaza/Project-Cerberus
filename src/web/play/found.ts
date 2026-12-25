// Marking, on the page, the words that were looked for.
//
// A story's rows are drawn in many ways (speech, narration, letters, things that
// happened), and none of them should have to know about finding. So the words
// are marked from outside: the row's text is read as the browser holds it, the
// places are worked out, and the browser is asked to paint them (the CSS Custom
// Highlight API). Nothing in the row is changed. Where a browser cannot paint
// them, the line is still brought into the window.

const NAME = "found";

/** Parts of a row that are not the story's words: the name over them, the row's own few words, a private note. */
const NOT_WORDS = ".beat-name, .msg-tools, .msg-foot, .private-note, .sr-only, .face, button, a, textarea";

/** Where one paragraph of a row ends and the next begins. Nothing typed can find it, so nothing is found across it. */
const BREAK = "\u0000";

/** Every place in the row where the pattern finds something, in the order they are read. */
export function placesIn(row: Element, pattern: RegExp): Range[] {
  const doc = row.ownerDocument;
  const walker = doc.createTreeWalker(row, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node.parentElement?.closest(NOT_WORDS) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const pieces: { node: Text; start: number; end: number }[] = [];
  let joined = "";
  let paragraph: Element | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const inside = text.parentElement?.closest("p, li, blockquote, pre, div") ?? null;
    if (pieces.length > 0 && inside !== paragraph) joined += BREAK;
    paragraph = inside;
    pieces.push({ node: text, start: joined.length, end: joined.length + text.data.length });
    joined += text.data;
  }

  const places: Range[] = [];
  const find = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  let from = 0;
  for (let hit = find.exec(joined); hit; hit = find.exec(joined)) {
    if (hit[0].length === 0) {
      find.lastIndex++;
      continue;
    }
    const start = hit.index;
    const end = start + hit[0].length;
    while (from < pieces.length && pieces[from]!.end <= start) from++;
    let to = from;
    while (to < pieces.length && pieces[to]!.end < end) to++;
    const first = pieces[from];
    const last = pieces[to];
    if (!first || !last) break;
    const range = doc.createRange();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    places.push(range);
  }
  return places;
}

const canPaint = (): boolean => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";

/** Has the browser paint those places. They stay painted until `clearFound`. */
export function paintFound(places: readonly Range[]): void {
  if (!canPaint()) return;
  if (places.length === 0) CSS.highlights.delete(NAME);
  else CSS.highlights.set(NAME, new Highlight(...places));
}

export function clearFound(): void {
  if (canPaint()) CSS.highlights.delete(NAME);
}
