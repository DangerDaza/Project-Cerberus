// Finding words in a story.
//
// After weeks of play the line you want ("what did she say about the ferry?")
// is a long way up. This looks through a story's lines for the words typed,
// and says which lines have them, who is speaking there, and what stands
// round them.
//
// It reads the words as the screen shows them: a reply's speaker tags and the
// rule book's requests are not part of them, and neither are the marks of
// *emphasis*. Private notes to the narrator are never read: they are not part
// of the story.
//
// Pure: lines and a few typed words in, what was found out.

import { EMPHASIS, parseBlocks } from "./blocks.ts";
import { withoutGoodsTags } from "./rulebook-goods.ts";
import { withoutCheckTag } from "./rulebook-play.ts";
import type { StoryMessage } from "./types.ts";

/** Fewer letters than this find too much to be of use. */
export const SHORTEST = 2;
/** At most this many lines are listed. More than that and another word is wanted, not a longer list. */
export const MOST = 100;
/** How many letters are shown before and after the words found. */
const BEFORE = 60;
const AFTER = 110;

const SYNTAX = /[.*+?^${}()|[\]\\]/g;
const SAME: Record<string, string> = {
  "'": "['’‘]",
  "’": "['’‘]",
  "‘": "['’‘]",
  '"': '["“”]',
  "“": '["“”]',
  "”": '["“”]',
  "-": "[-–—]",
  "–": "[-–—]",
  "—": "[-–—]",
};

/**
 * The pattern that finds what was typed, or null when too little was typed.
 * Capitals do not matter. A space finds any run of spaces and line breaks, and
 * a straight quote mark, apostrophe or dash finds the curled and long ones a
 * narrator writes, which nobody types.
 */
export function patternFor(query: string): RegExp | null {
  const typed = query.trim().replace(/\s+/g, " ");
  if ([...typed].length < SHORTEST) return null;
  const source = [...typed].map((ch) => (ch === " " ? "\\s+" : (SAME[ch] ?? ch.replace(SYNTAX, "\\$&")))).join("");
  return new RegExp(source, "giu");
}

const EMPHASISED = new RegExp(EMPHASIS, "g");
/** Words without the marks of emphasis round them, as the screen shows them. */
export function plainWords(text: string): string {
  return text.replace(EMPHASISED, (m) => m.replace(/^\*+|\*+$/g, ""));
}

/** One stretch of a line: narration, one person speaking, or something that happened. */
export interface Passage {
  /** Who is speaking, or null for narration and for things that happened. */
  who: string | null;
  text: string;
}

/** A line's words as the screen shows them, in the stretches it shows them in. */
export function passagesOf(m: StoryMessage, opts: { knownNames?: readonly string[]; playerName?: string } = {}): Passage[] {
  if (m.role === "player") return m.text.trim() ? [{ who: opts.playerName ?? "You", text: m.text }] : [];
  if (m.role === "narrator") {
    return parseBlocks(withoutCheckTag(withoutGoodsTags(m.text)), { knownNames: opts.knownNames }).map((b) => ({
      who: b.type === "speech" ? b.speaker : b.type === "drawn" && b.from ? b.from : null,
      text: plainWords(b.text),
    }));
  }
  // How a fight went is told in words, and is read like any other.
  if (m.dice?.fight?.type === "end" && m.dice.fight.summary) return [{ who: null, text: m.text }];
  // Something that happened. Dice and the start of a scene are drawn from what they hold, not from words, and are left out.
  if (m.kind === "dice" || m.kind === "scene") return [];
  return m.text.trim() ? [{ who: null, text: m.text }] : [];
}

export interface Found {
  /** The line's own number. */
  id: number;
  /** Where the line is in the story, counted from 0. */
  at: number;
  /** Which scene it is in, counted from 1. */
  scene: number;
  role: StoryMessage["role"];
  /** Who is speaking where the words were first found, or null. */
  who: string | null;
  /** What stands before the words, the words as they are written there, and what stands after. */
  before: string;
  hit: string;
  after: string;
  /** How many times the words are in this line. */
  times: number;
  /** How many replies have been written since this line. The newest reply, and what was written to get it, are 0. */
  back: number;
}

export interface FoundAll {
  /** The lines that have the words, the newest first, at most `MOST` of them. */
  lines: Found[];
  /** How many lines have them in all. */
  total: number;
}

const oneLine = (s: string): string => s.replace(/\s+/g, " ");

function cutBefore(s: string): string {
  const flat = oneLine(s).trimStart();
  if (flat.length <= BEFORE) return flat;
  const tail = flat.slice(flat.length - BEFORE);
  const space = tail.indexOf(" ");
  return `… ${space >= 0 && space < 20 ? tail.slice(space + 1) : tail}`;
}

function cutAfter(s: string): string {
  const flat = oneLine(s).trimEnd();
  if (flat.length <= AFTER) return flat;
  const head = flat.slice(0, AFTER);
  const space = head.lastIndexOf(" ");
  return `${space > AFTER - 20 ? head.slice(0, space) : head} …`;
}

/**
 * Every line of the story that has the words, the newest first.
 * Null when too little was typed to look for.
 */
export function findInStory(
  messages: readonly StoryMessage[],
  query: string,
  opts: { knownNames?: readonly string[]; playerName?: string; most?: number } = {},
): FoundAll | null {
  const pattern = patternFor(query);
  if (!pattern) return null;
  const most = opts.most ?? MOST;
  // A quick look at the line as it is written spares taking most lines apart. The marks of
  // emphasis are taken out for it, as they are from the words shown; when one was typed, it is skipped.
  const quick = query.includes("*") ? null : new RegExp(pattern.source, "iu");

  const sceneOf = new Map<number, number>();
  for (const m of messages) if (!sceneOf.has(m.sceneId)) sceneOf.set(m.sceneId, sceneOf.size + 1);

  const lines: Found[] = [];
  let total = 0;
  let later = 0;
  for (let at = messages.length - 1; at >= 0; at--) {
    const m = messages[at]!;
    const back = m.role === "narrator" ? later++ : Math.max(0, later - 1);
    if (quick && !quick.test(m.text.includes("*") ? m.text.replaceAll("*", "") : m.text)) continue;
    let first: Omit<Found, "times" | "back"> | null = null;
    let times = 0;
    for (const passage of passagesOf(m, opts)) {
      pattern.lastIndex = 0;
      for (let hit = pattern.exec(passage.text); hit; hit = pattern.exec(passage.text)) {
        if (hit[0].length === 0) {
          pattern.lastIndex++;
          continue;
        }
        times++;
        first ??= {
          id: m.id,
          at,
          scene: sceneOf.get(m.sceneId) ?? 1,
          role: m.role,
          who: passage.who,
          before: cutBefore(passage.text.slice(0, hit.index)),
          hit: oneLine(hit[0]),
          after: cutAfter(passage.text.slice(hit.index + hit[0].length)),
        };
      }
    }
    if (!first) continue;
    total++;
    if (lines.length < most) lines.push({ ...first, times, back });
  }
  return { lines, total };
}
