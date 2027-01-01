// Who speaks inside the narration, counted by code. And what the narrator was
// told before it was asked to mark everyone who speaks, to play the same scene
// both ways.

import { parseBlocks } from "../../shared/blocks.ts";
import { NARRATOR_RULES } from "../narrator/rules.ts";

const IN_CAST = " Someone in the cast is spelled exactly as there.";
const START = "Everyone who speaks is written this way";
const END = "What someone says never stands inside a paragraph of narration";

/** The prompts as they were: the rules without the part about everyone, and a last line that says nothing of it. */
export function promptsBefore(rules: string = NARRATOR_RULES): Record<string, string> {
  const parts = rules.split("\n\n");
  const from = parts.findIndex((p) => p.startsWith(START));
  const to = parts.findIndex((p) => p.startsWith(END));
  if (from < 0 || to < from || rules.split(IN_CAST).length !== 2) throw new Error("The narrator's rules no longer hold what this test is about, or hold it twice.");
  parts.splice(from, to - from + 1);
  const narrator = parts.join("\n\n").replace(IN_CAST, "").replace("in square brackets, then what", "in square brackets, spelled exactly as in the cast, then what");
  return { narrator, "who-speaks": "Write what happens next." };
}

export interface Faces {
  /** Speakers that were marked and are not in the cast, each once. */
  strangers: string[];
  /** Paragraphs marked as somebody outside the cast speaking. */
  marked: number;
  /** Paragraphs of narration with quoted words in them. */
  unmarked: string[];
}

export function countFaces(replies: readonly string[], cast: readonly string[]): Faces {
  const known = new Set(cast.map((n) => n.toLowerCase()));
  const out: Faces = { strangers: [], marked: 0, unmarked: [] };
  for (const b of replies.flatMap((r) => parseBlocks(r, { knownNames: cast }))) {
    if (b.type === "speech" && !known.has(b.speaker.toLowerCase())) {
      out.marked++;
      if (!out.strangers.includes(b.speaker)) out.strangers.push(b.speaker);
    }
    if (b.type === "narration" && /["\u201c][^"\u201c\u201d]*\p{L}[^"\u201c\u201d]*["\u201d]/u.test(b.text)) out.unmarked.push(b.text);
  }
  return out;
}
