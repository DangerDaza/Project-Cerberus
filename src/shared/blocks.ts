// The narrator writes plain paragraphs. A paragraph that starts with a name in
// square brackets is that person speaking; everything else is narration.
//
//   Rain ticks against the window.
//
//   [Sarah] "You slept through the night."
//
// A paragraph that starts with one of four words in square brackets is
// something written inside the story, shown as the thing it is: a message on
// a phone, a letter, a note, a sign. The narrator writes only the mark and
// the words; how it looks is the screen's work, never the narrator's.
//
//   [text from Hanne Lund]
//   Running late. Start without me.
//
//   [letter from Piet Oduya]
//   Hanne,
//   The keys are under the blue pot.
//   Piet
//
//   [sign]
//   NO ENTRY AFTER DARK
//
// The format is deliberately simple so any model can write it and it can be
// shown while it is still being written.

export const DRAWN_KINDS = ["text", "letter", "note", "sign"] as const;
export type DrawnKind = (typeof DRAWN_KINDS)[number];

export type Block =
  /** `joined` is set where the narrator wrote it in one paragraph with the block before it: see `pageBlocks`. */
  | { type: "narration"; text: string; joined?: true }
  | { type: "speech"; speaker: string; text: string; joined?: true }
  /** `from` and `to` are empty when the mark names nobody. Lines inside `text` are kept as written. */
  | { type: "drawn"; kind: DrawnKind; from: string; to: string; text: string };

/** The pattern of *emphasis* and **strong emphasis**, as the narrator writes them. */
export const EMPHASIS = String.raw`\*\*[^*\n]+\*\*|\*[^*\n]+\*`;

const TAG = /^\[([^\]\n]{1,60})\]\s*/;
// "message" and "notice" are what a model reaches for in place of "text" and "sign".
const DRAWN = /^(text|message|letter|note|sign|notice)(?:\s+(from|to)\s+(.+?))?(?:\s+(from|to)\s+(.+?))?$/i;
const KIND_OF: Record<string, DrawnKind> = { text: "text", message: "text", letter: "letter", note: "note", sign: "sign", notice: "sign" };

/** What a mark in square brackets says is drawn, or null when it is a speaker's name. */
export function drawnMark(tag: string): { kind: DrawnKind; from: string; to: string } | null {
  const m = DRAWN.exec(tag.trim());
  if (!m) return null;
  const who = { from: "", to: "" };
  if (m[2] && m[3]) who[m[2].toLowerCase() as "from" | "to"] = m[3].trim();
  if (m[4] && m[5]) who[m[4].toLowerCase() as "from" | "to"] = m[5].trim();
  return { kind: KIND_OF[m[1]!.toLowerCase()]!, ...who };
}

/** The few words over something written that say what it is: "Message from Hanne Lund", "A sign". */
export function drawnLabel(b: { kind: DrawnKind; from: string; to: string }): string {
  const what = { text: "Message", letter: "Letter", note: "Note", sign: "Sign" }[b.kind];
  if (b.from && b.to) return `${what} from ${b.from} to ${b.to}`;
  if (b.from) return `${what} from ${b.from}`;
  if (b.to) return `${what} to ${b.to}`;
  return `A ${what.toLowerCase()}`;
}

/** The words of something written, with the quotation marks a model may put round the whole of it taken off. */
function written(text: string): string {
  const t = text.trim();
  const m = /^["“]([^"“”]*)["”]$/.exec(t);
  return m ? m[1]!.trim() : t;
}
const MAX_TAG = 62;

function fallbackSpeaker(paragraph: string, knownNames: readonly string[]): { speaker: string; rest: string } | null {
  // Some models write `Name: "..."` or `**Name:** "..."` whatever they are told.
  // Accept that only for names we already know, so ordinary prose with a colon
  // is never mistaken for speech.
  const m = /^\*{0,2}([^:*\n]{1,60}?)\*{0,2}:\*{0,2}\s+(?=["“'‘])/.exec(paragraph);
  if (!m?.[1]) return null;
  const name = m[1].trim();
  const known = knownNames.find((k) => k.toLowerCase() === name.toLowerCase());
  if (!known) return null;
  return { speaker: known, rest: paragraph.slice(m[0].length) };
}

/**
 * Split narrator text into narration and speech.
 * With `streaming` set, an unfinished speaker tag at the very end is held back
 * so a half-written "[Sar" never flashes on screen as narration.
 */
export function parseBlocks(
  text: string,
  opts: { knownNames?: readonly string[]; streaming?: boolean } = {},
): Block[] {
  const known = opts.knownNames ?? [];
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const blocks: Block[] = [];
  paragraphs.forEach((p, i) => {
    const isLast = i === paragraphs.length - 1;
    if (opts.streaming && isLast && p.startsWith("[") && !p.includes("]") && p.length < MAX_TAG) {
      return;
    }
    const tag = TAG.exec(p);
    const mark = tag?.[1] ? drawnMark(tag[1]) : null;
    if (tag && mark) {
      blocks.push({ type: "drawn", kind: mark.kind, from: mark.from && canonicalName(mark.from, known), to: mark.to && canonicalName(mark.to, known), text: written(p.slice(tag[0].length)) });
      return;
    }
    if (tag?.[1]) {
      const speaker = canonicalName(tag[1].trim(), known);
      blocks.push({ type: "speech", speaker, text: p.slice(tag[0].length).trim() });
      return;
    }
    const fb = fallbackSpeaker(p, known);
    if (fb) {
      blocks.push({ type: "speech", speaker: fb.speaker, text: fb.rest.trim() });
      return;
    }
    blocks.push({ type: "narration", text: p });
  });
  return blocks;
}

const CLOSED_BY: Record<string, string> = { "\u201c": "\u201d", "\u201e": "\u201c\u201d", "\u00ab": "\u00bb" };

/** The stretches of a text that stand in quotation marks, marks included. One that is never closed runs to the end. */
function quotedSpans(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const open: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const inner = open.at(-1);
    let closes = false;
    if (c === '"') {
      // Inside speech, a plain mark after a space and before a word opens a quote within it: "He said "go" to me."
      const opens = inner === undefined || (/\s/.test(text[i - 1] ?? "") && /[^\s"]/.test(text[i + 1] ?? ""));
      closes = !opens;
    } else if (inner !== undefined && (CLOSED_BY[inner] ?? "\u201d").includes(c)) closes = true;
    else if (!(c in CLOSED_BY)) continue;
    if (closes) {
      open.pop();
      if (open.length === 0) out.push({ start, end: i + 1 });
    } else {
      if (open.length === 0) start = i;
      open.push(c);
    }
  }
  if (open.length > 0) out.push({ start, end: text.length });
  return out;
}

/** What someone's paragraph holds, cut into what they say and what is told around it. */
function spokenAndTold(text: string): { said: boolean; text: string }[] {
  const hasWords = (t: string): boolean => /[\p{L}\p{N}]/u.test(t);
  // Words the narrator only names, as in `He calls it "the pit" and leaves.`, are not said:
  // they stand in the middle of a sentence and end without a mark of their own.
  const spoken = quotedSpans(text).filter((s) => {
    const before = text.slice(0, s.start).trimEnd();
    const words = text.slice(s.start + 1, s.end).replace(/["\u201c\u201d\u00bb]$/, "");
    return !hasWords(before) || /[.,:;!?\u2026\u2013\u2014\-"\u201d\u00bb*]$/.test(before) || /[.,!?\u2026\u2013\u2014\-*]\s*$/.test(words);
  });
  const whole = [{ said: true, text }];
  // Without quotation marks there is no telling speech from a gesture, so it stays theirs.
  if (spoken.length === 0) return whole;
  const cuts = [...new Set([0, ...spoken.flatMap((s) => [s.start, s.end]), text.length])];
  const pieces: { said: boolean; from: number; to: number }[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [from, to] = [cuts[i]!, cuts[i + 1]!];
    // A dash or an asterisk between two quotes is nobody's words, and stays with what is said.
    const said = spoken.some((s) => s.start === from) || !hasWords(text.slice(from, to));
    const last = pieces.at(-1);
    if (last?.said === said) last.to = to;
    else pieces.push({ said, from, to });
  }
  // *Emphasis* that runs across a cut would leave half a pair of asterisks on either side.
  for (const m of text.matchAll(new RegExp(EMPHASIS, "g"))) {
    if (pieces.some((p) => m.index < p.from && p.from < m.index + m[0].length)) return whole;
  }
  return pieces.map((p) => ({ said: p.said, text: text.slice(p.from, p.to).trim() })).filter((p) => p.text);
}

/**
 * The blocks of a reply as a screen shows them and a voice reads them: a
 * person's own hold only what they say, and whatever the narrator tells in the
 * same paragraph, before, between or after the quotes, is narration. The
 * records go by `parseBlocks`, where a paragraph is whole.
 */
export function pageBlocks(text: string, opts: { knownNames?: readonly string[]; streaming?: boolean } = {}): Block[] {
  return parseBlocks(text, opts).flatMap((b): Block[] => {
    if (b.type !== "speech") return [b];
    return spokenAndTold(b.text).map((p, i): Block => {
      const joined = i > 0 ? ({ joined: true } as const) : {};
      return p.said ? { type: "speech", speaker: b.speaker, text: p.text, ...joined } : { type: "narration", text: p.text, ...joined };
    });
  });
}

/** A run of blocks that stand together on the page: narration, or one person speaking. */
export interface Row {
  /** Who is speaking, or null for narration. */
  speaker: string | null;
  /** Where its blocks are in the list the rows were made from. */
  blocks: number[];
  /** True for something written inside the story, which always stands in a row of its own. */
  drawn?: true;
}

/**
 * Puts blocks into rows the way a screen shows them. Each run of narration is
 * one row, and so is each run of one person's speech, so that a speaker's
 * face and name stand once beside all they say before someone else does.
 */
export function rowsOf(blocks: readonly Block[]): Row[] {
  const rows: Row[] = [];
  blocks.forEach((b, i) => {
    if (b.type === "drawn") {
      rows.push({ speaker: null, blocks: [i], drawn: true });
      return;
    }
    const speaker = b.type === "speech" ? b.speaker : null;
    const last = rows[rows.length - 1];
    const carriesOn = last !== undefined && !last.drawn && (last.speaker === null ? speaker === null : speaker !== null && last.speaker.toLowerCase() === speaker.toLowerCase());
    if (carriesOn) last.blocks.push(i);
    else rows.push({ speaker, blocks: [i] });
  });
  return rows;
}

function canonicalName(name: string, known: readonly string[]): string {
  return known.find((k) => k.toLowerCase() === name.toLowerCase()) ?? name;
}

/** Everyone who speaks in a piece of narrator text, in order of first appearance. */
export function speakersIn(text: string, knownNames: readonly string[] = []): string[] {
  const seen: string[] = [];
  for (const b of parseBlocks(text, { knownNames })) {
    if (b.type === "speech" && !seen.some((s) => s.toLowerCase() === b.speaker.toLowerCase())) {
      seen.push(b.speaker);
    }
  }
  return seen;
}
