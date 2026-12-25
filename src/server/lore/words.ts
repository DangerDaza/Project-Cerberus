// The words the narrator is told lore with.
//
// Three short texts go in front of what the lorebooks say: one for what stays
// with the world's description, one for what comes up for a reply, and one
// for what is kept for last. In Settings they are one prompt ("What the
// narrator is told about lorebooks"), written one under the other with a line
// of dashes between, so a person can change them and restore them like every
// other prompt the app runs on.

import { edited } from "../edited.ts";

const WORLD =
  "# What the world's lorebooks say\nWritten about this world before any story in it began. Take it as how things stand, and as common knowledge unless an entry says who knows it. Where the story so far or your memory shows that something has changed since, the story is right.";

const REPLY =
  "From the world's lorebooks, because it bears on this moment. It was written before this story began: it is background to draw on, not news to announce, and it is common knowledge unless an entry says who knows it. Where the story so far or your memory shows that something has changed since, the story is right.";

const LAST = "From the world's lorebooks, to keep in mind as you write this reply:";

/** The three texts as Settings shows them: one under the other, a line of dashes between. */
export const LORE_WORDS = [WORLD, REPLY, LAST].join("\n\n---\n\n");

export interface LoreWords {
  /** Before entries told with the world's description. */
  world: string;
  /** Before entries that come up for the reply being written. */
  reply: string;
  /** Before entries kept for last. */
  last: string;
}

/**
 * A text split at its lines of dashes. A part that is missing or empty is
 * the default's, so a version with a line of dashes lost still tells lore
 * with words in front of it.
 */
export function splitLoreWords(text: string): LoreWords {
  const parts = text.split(/^[ \t]*-{3,}[ \t]*$/m).map((p) => p.trim());
  return { world: parts[0] || WORLD, reply: parts[1] || REPLY, last: parts[2] || LAST };
}

/** The words in force: the person's own version if they have one, otherwise the default. */
export function loreWords(): LoreWords {
  return splitLoreWords(edited("lore", LORE_WORDS));
}
