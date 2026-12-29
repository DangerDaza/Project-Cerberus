// How people talk in a run of replies, counted by code: how long a spoken
// sentence is, and how many are only a few words. And the narrator's rules as
// they were before they said anything of it, to play the same scene both ways.

import { NARRATOR_RULES } from "../narrator/rules.ts";

/** How the paragraph about whole sentences begins, in the narrator's rules. */
const TALK_RULE = "People talk the way someone talks when";
/** The rules' one example line, now and as it was. */
const EXAMPLE = "\"It's only the cat, and she'll be back when she's hungry, so I wouldn't lose any sleep over it.\"";
const EXAMPLE_BEFORE = "\"It's a cat. Cats wander.\"";

/** The narrator's rules without that paragraph and with the old example. Throws when there is nothing to take out. */
export function rulesBefore(rules: string = NARRATOR_RULES): string {
  const parts = rules.split("\n\n");
  const kept = parts.filter((p) => !p.startsWith(TALK_RULE));
  if (kept.length !== parts.length - 1 || rules.split(EXAMPLE).length !== 2) throw new Error("The narrator's rules no longer hold what this test is about, or hold it twice.");
  return kept.join("\n\n").replace(EXAMPLE, EXAMPLE_BEFORE);
}

export interface Talk {
  lines: number;
  sentences: number;
  /** Words in the middle sentence, by length. */
  median: number;
  /** Sentences under five words, as a part of all of them, 0 to 1. */
  short: number;
  /** Words that are spoken, as a part of all words, 0 to 1. */
  share: number;
}

const words = (s: string): number => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Every quoted line in these replies, measured. */
export function measureTalk(replies: readonly string[]): Talk {
  const quotes = replies.flatMap((r) => [...r.matchAll(/["\u201c]([^"\u201c\u201d]+)["\u201d]/g)].map((m) => m[1]!.trim()));
  const lengths = quotes.flatMap((q) => q.split(/(?<=[.!?\u2026])\s+/).map(words)).filter((n) => n > 0).sort((a, b) => a - b);
  const all = words(replies.join(" ").replace(/\[[^\]]*\]/g, " "));
  const mid = Math.floor(lengths.length / 2);
  return {
    lines: quotes.length,
    sentences: lengths.length,
    median: lengths.length === 0 ? 0 : lengths.length % 2 ? lengths[mid]! : (lengths[mid - 1]! + lengths[mid]!) / 2,
    short: lengths.length === 0 ? 0 : lengths.filter((n) => n < 5).length / lengths.length,
    share: all === 0 ? 0 : quotes.reduce((n, q) => n + words(q), 0) / all,
  };
}
