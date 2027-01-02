// Which part of a reply a head caused, found in the reply as a screen draws it.
//
// When the story shows what a head brought in, the reader of that reply keeps
// the words that showed it. This finds those words again, block by block, and
// widens them to whole sentences, so that a screen can set them apart. Nothing
// here decides how that looks.

import { EMPHASIS, type Block } from "./blocks.ts";
import { locateQuote, type Span } from "./quote.ts";
import type { HeadName } from "./rules.ts";

/** A stretch of one block's text that a head caused. */
export interface HeadSpan extends Span {
  head: HeadName;
}

export interface MarkedBlocks {
  /** For each block, in order: the stretches of its text that a head caused. They are in order and never overlap. */
  spans: HeadSpan[][];
  /** How many of the marks could not be found in these blocks. Nothing is set apart for those. */
  lost: number;
}

/** Titles that end in a full stop without ending a sentence. */
const TITLES = new Set(["mr", "mrs", "ms", "dr", "st", "mt", "sr", "jr", "prof", "capt", "col", "gen", "lt", "sgt", "rev", "hon", "messrs", "mme", "mlle"]);

/**
 * The sentences of a text, as stretches of it. A sentence ends at a full stop,
 * a question mark, an exclamation mark or an ellipsis, with any closing quote
 * marks, and only if what follows does not carry on in a small letter, as in
 * `"Stop!" she said.` A title such as "Dr." or a single initial ends nothing.
 * Whatever is left at the end is a sentence too.
 */
export function sentenceSpans(text: string): Span[] {
  const skipSpace = (i: number): number => {
    while (i < text.length && /\s/.test(text[i]!)) i++;
    return i;
  };
  const out: Span[] = [];
  let start = skipSpace(0);
  for (const m of text.matchAll(/([.!?\u2026]+)["'\u201D\u2019)\]*_]*(?=\s|$)/gu)) {
    const stop = m.index + m[0].length;
    if (stop <= start) continue;
    const next = skipSpace(stop);
    if (next < text.length) {
      if (/^\p{Ll}/u.test(text.slice(next))) continue;
      if (m[1] === ".") {
        const word = /\p{L}+$/u.exec(text.slice(start, m.index))?.[0] ?? "";
        if (TITLES.has(word.toLowerCase()) || /^\p{Lu}$/u.test(word)) continue;
      }
    }
    out.push({ start, end: stop });
    start = next;
  }
  if (start < text.length) out.push({ start, end: text.trimEnd().length });
  return out;
}

/** A stretch made as wide as the sentences it touches. */
function wholeSentences(text: string, span: Span): Span {
  const touched = sentenceSpans(text).filter((s) => s.start < span.end && span.start < s.end);
  if (touched.length === 0) return span;
  return { start: Math.min(span.start, touched[0]!.start), end: Math.max(span.end, touched.at(-1)!.end) };
}

/**
 * Stretches put in order and kept apart. One that would begin or end inside
 * *emphasis* takes in the whole of it, so that no piece is ever left with half
 * a pair of marks. Where two heads claim the same words, the earlier keeps them.
 */
function settle(text: string, spans: HeadSpan[]): HeadSpan[] {
  const pairs = [...text.matchAll(new RegExp(EMPHASIS, "g"))].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  const wide = spans.map((s) => {
    let { start, end } = s;
    for (const p of pairs) {
      if (p.start < start && start < p.end) start = p.start;
      if (p.start < end && end < p.end) end = p.end;
    }
    return { start, end, head: s.head };
  });
  wide.sort((a, b) => a.start - b.start || a.end - b.end);
  const out: HeadSpan[] = [];
  for (const s of wide) {
    const last = out.at(-1);
    if (!last || s.start >= last.end) out.push(s);
    else if (s.head === last.head) last.end = Math.max(last.end, s.end);
    else if (s.end > last.end) out.push({ ...s, start: last.end });
  }
  return out;
}

/**
 * Where in the blocks of a reply each head's doing is. The words are looked
 * for in the reply as its reader saw it, with every speaker's name where the
 * narrator wrote it, so a quote that runs from one paragraph into the next is
 * still found. A speaker's name is never part of a stretch.
 */
export function markBlocks(blocks: readonly Block[], marks: readonly { head: HeadName; quote: string }[]): MarkedBlocks {
  let reply = "";
  const at: number[] = [];
  blocks.forEach((b, i) => {
    // Cut from one paragraph for the page: put back as it was written.
    const joined = b.type !== "drawn" && b.joined === true;
    if (i > 0) reply += joined ? " " : "\n\n";
    if (b.type === "speech" && !joined) reply += `[${b.speaker}] `;
    at.push(reply.length);
    reply += b.text;
  });
  const spans: HeadSpan[][] = blocks.map(() => []);
  let lost = 0;
  for (const mark of marks) {
    let placed = false;
    for (const found of locateQuote(reply, mark.quote) ?? []) {
      blocks.forEach((b, i) => {
        const start = Math.max(found.start, at[i]!) - at[i]!;
        const end = Math.min(found.end, at[i]! + b.text.length) - at[i]!;
        if (end <= start) return;
        spans[i]!.push({ ...wholeSentences(b.text, { start, end }), head: mark.head });
        placed = true;
      });
    }
    if (!placed) lost++;
  }
  return { spans: blocks.map((b, i) => settle(b.text, spans[i]!)), lost };
}

/** A block's text cut into pieces, in order: each piece is a head's doing, or nobody's. Put together again they are the text. */
export function cutBlock(text: string, spans: readonly HeadSpan[]): { text: string; head: HeadName | null }[] {
  const out: { text: string; head: HeadName | null }[] = [];
  let from = 0;
  for (const s of spans) {
    if (s.start > from) out.push({ text: text.slice(from, s.start), head: null });
    out.push({ text: text.slice(s.start, s.end), head: s.head });
    from = s.end;
  }
  if (from < text.length || out.length === 0) out.push({ text: text.slice(from), head: null });
  return out;
}
