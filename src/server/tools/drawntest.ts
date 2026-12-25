// The drawn messages test: does a real narrator set a message, a letter, a
// note or a sign apart with the mark the page draws from?
//
// A short story in which nearly every line of the player's makes something
// written be read. Counting is by code alone: the same reading the page does
// (parseBlocks) says whether a reply holds a drawn thing and of which kind.
// It also counts the ways this goes wrong: markup written in place of the
// mark, a mark the page does not know, a drawn thing with no words in it, and
// drawn things where nothing written was read.

import { parseBlocks, type DrawnKind } from "../../shared/blocks.ts";
import type { PresetScript } from "./presettest.ts";

export interface DrawnScript extends PresetScript {
  scenes: (PresetScript["scenes"][number] & { wants: (DrawnKind | "")[] })[];
}

export interface DrawnCount {
  /** Lines of the player's that had something written be read, and replies to them that drew something. */
  asked: number;
  drew: number;
  /** Of those, how many drew the kind of thing that was asked for. */
  rightKind: number;
  /** Lines where nothing written was read, and replies to them that drew something anyway. */
  plain: number;
  drewUnasked: number;
  /** Drawn things in all, and how many name who wrote them. */
  drawn: number;
  named: number;
  /** Drawn things with no words in them. */
  empty: number;
  /** Replies with markup in them: an angle-bracket tag, a code fence, a row of pipes. */
  markup: number;
  /** Marks in square brackets that are neither a person of the story nor a kind the page knows. */
  unknownMarks: number;
  /** Replies that could not be written. */
  failed: number;
  /** For each kind asked for: how often, and how often it was drawn as that kind. */
  byKind: Record<DrawnKind, { asked: number; right: number }>;
}

const MARKUP = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>|```|^\s*\|.*\|\s*$/im;

/** Counts one telling. `names` are the people of the story, so a speaker's mark is not taken for an unknown one. */
export function countDrawn(turns: readonly { reply: string; failed: boolean }[], wants: readonly (DrawnKind | "")[], names: readonly string[]): DrawnCount {
  const kinds = (): DrawnCount["byKind"] => ({ text: { asked: 0, right: 0 }, letter: { asked: 0, right: 0 }, note: { asked: 0, right: 0 }, sign: { asked: 0, right: 0 } });
  const out: DrawnCount = { asked: 0, drew: 0, rightKind: 0, plain: 0, drewUnasked: 0, drawn: 0, named: 0, empty: 0, markup: 0, unknownMarks: 0, failed: 0, byKind: kinds() };
  const known = names.map((n) => n.toLowerCase());
  turns.forEach((turn, i) => {
    const want = wants[i] ?? "";
    if (turn.failed) {
      out.failed++;
      return;
    }
    const blocks = parseBlocks(turn.reply, { knownNames: names });
    const drawn = blocks.filter((b) => b.type === "drawn");
    out.drawn += drawn.length;
    out.named += drawn.filter((b) => b.type === "drawn" && (b.from || b.to)).length;
    out.empty += drawn.filter((b) => b.type === "drawn" && !b.text.trim()).length;
    if (MARKUP.test(turn.reply)) out.markup++;
    for (const b of blocks) {
      if (b.type !== "speech") continue;
      const who = b.speaker.toLowerCase();
      // Someone the narrator brought in is a speaker too: a name has a capital and no more than four words.
      const looksLikeName = /^\p{Lu}/u.test(b.speaker) && b.speaker.split(/\s+/).length <= 4 && !/\b(from|to|text|message|letter|note|sign|email|card|notice|screen|phone)\b/i.test(b.speaker);
      if (!known.some((n) => n === who || n.split(" ")[0] === who) && !looksLikeName) out.unknownMarks++;
    }
    if (want) {
      out.asked++;
      out.byKind[want].asked++;
      if (drawn.length > 0) out.drew++;
      if (drawn.some((b) => b.type === "drawn" && b.kind === want)) {
        out.rightKind++;
        out.byKind[want].right++;
      }
    } else {
      out.plain++;
      if (drawn.length > 0) out.drewUnasked++;
    }
  });
  return out;
}

/** Several tellings added up. */
export function addDrawn(counts: readonly DrawnCount[]): DrawnCount {
  const first = countDrawn([], [], []);
  for (const c of counts) {
    for (const k of ["asked", "drew", "rightKind", "plain", "drewUnasked", "drawn", "named", "empty", "markup", "unknownMarks", "failed"] as const) first[k] += c[k];
    for (const kind of Object.keys(first.byKind) as DrawnKind[]) {
      first.byKind[kind].asked += c.byKind[kind].asked;
      first.byKind[kind].right += c.byKind[kind].right;
    }
  }
  return first;
}
