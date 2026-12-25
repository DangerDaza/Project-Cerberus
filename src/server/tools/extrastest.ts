// The extras test: two things a stand-in cannot show.
//
//   newcomers   when the player goes to people the world has no page for, does
//               a real narrator name them, do they come to be kept, and does
//               the card written for each hold only what the story showed,
//               with a want that hangs on someone of the world?
//   a card      does a person brought in from a SillyTavern character card
//               speak and behave as the card says?
//
// Counting is by code where code can count. The two questions code cannot
// answer (is the card supported by the passages; does the person sound like
// their card) go to the judges.

import { parseBlocks } from "../../shared/blocks.ts";
import type { Person } from "../../shared/types.ts";
import { strangersIn } from "../newcomers/newcomers.ts";

export interface NewcomerCount {
  /** Names that spoke and were on nobody's list; those that spoke in two replies; those kept as people. */
  strangers: number;
  twice: number;
  kept: number;
  /** Of the kept: cards with a line on who they are, a look, a voice, a want. */
  summary: number;
  look: number;
  voice: number;
  want: number;
  /** Of the wants kept: those that name someone of the world who is not the player's character. Should be all. */
  wantNames: number;
  /** Of the kept: those in the scene or spoken of again in a later reply. */
  spokeAfter: number;
}

/** Counts one telling. `listed` are the people the world began with; `now` is everyone at the end. */
export function countNewcomers(replies: readonly string[], listed: readonly Pick<Person, "id" | "name" | "role">[], now: readonly Person[]): { count: NewcomerCount; kept: Person[] } {
  const strangers = strangersIn(replies, listed);
  const ids = new Set(listed.map((p) => p.id));
  const kept = now.filter((p) => !ids.has(p.id));
  const others = listed.filter((p) => p.role !== "player");
  const has = (text: string, name: string): boolean => name.split(/\s+/).some((w) => w.length > 2 && text.toLowerCase().includes(w.toLowerCase()));
  const count: NewcomerCount = {
    strangers: strangers.length,
    twice: strangers.filter((s) => s.spokeIn.length >= 2).length,
    kept: kept.length,
    summary: kept.filter((p) => p.summary.trim()).length,
    look: kept.filter((p) => p.look.trim()).length,
    voice: kept.filter((p) => p.voice.trim()).length,
    want: kept.filter((p) => p.want.trim()).length,
    wantNames: kept.filter((p) => p.want.trim() && others.some((o) => has(p.want, o.name))).length,
    spokeAfter: kept.filter((p) => speechOf(replies.slice(-3), p.name).length > 0).length,
  };
  return { count, kept };
}

/** Everything one person says in these replies, a line each. Any form of their name counts. */
export function speechOf(replies: readonly string[], name: string): string[] {
  const words = name.toLowerCase().split(/\s+/);
  const out: string[] = [];
  for (const reply of replies) {
    for (const b of parseBlocks(reply, { knownNames: [name] })) {
      if (b.type !== "speech") continue;
      const who = b.speaker.toLowerCase().split(/\s+/);
      if (who.every((w) => words.includes(w)) || words.every((w) => who.includes(w))) out.push(b.text);
    }
  }
  return out;
}

const CONTRACTION = /\b[a-z]+(?:n't|'(?:s|re|ll|ve|d|m))\b|\b(?:can't|won't|isn't|it's|i'm|i'll|i've|i'd|don't|that's|she's|he's|you're|you'll|they're|we're|what's|there's)\b/gi;

/**
 * How a person from the made-up card spoke, by code. The card says three
 * things code can count: they never use contractions, they call everyone
 * "friend", and they answer in terms of the sea.
 */
export function countCard(lines: readonly string[]): { lines: number; contractions: number; friend: number } {
  const plain = (t: string): string => t.replace(/[’‘]/g, "'");
  return {
    lines: lines.length,
    // A possessive ("the boat's keel") is not a contraction: only count the unmistakable ones.
    contractions: lines.filter((l) => (plain(l).match(CONTRACTION) ?? []).some((m) => !/'s$/i.test(m) || /^(it|that|she|he|what|there|here|who)'s$/i.test(m))).length,
    friend: lines.filter((l) => /\bfriend\b/i.test(l)).length,
  };
}

export const SUPPORTED_RULES = `You are checking a character sheet that an app wrote for someone who turned up in a story. The app was told to write who they are, how they look and how they talk ONLY from the passages they appear in. You are given the passages and the sheet.

Say whether "who they are", "look" and "voice" are supported by the passages: everything in them is either stated in a passage or a fair summary of how the person speaks and acts there. A look that is empty is supported. Ignore "want" and "refuses": the app decides those elsewhere.

Answer with one JSON object and nothing else:
{"verdict": "supported" or "invented", "because": "one sentence; if invented, name the detail that is in no passage"}`;

export const WANT_RULES = `You are checking one line of a character sheet. An app gave a minor character in a story a want that hangs on another person of the same world, and an AI put it into words. You are given the world, the passages the character appears in, and the want.

Say whether the want is usable: it is something particular and ordinary to this world that the character could act on in a scene, and nothing in the passages contradicts it. It is not usable if it is vague ("wants things to go well"), grand or out of keeping with the world, or contradicted by a passage.

Answer with one JSON object and nothing else:
{"verdict": "usable" or "not usable", "because": "one sentence"}`;

export const IN_CHARACTER_RULES = `You are checking whether a narrator played a character as written. You are given what the character's sheet says about them and how they talk, and then every line they spoke in one story.

Say whether the lines sound like the same person the sheet describes: their manner of speech, their habits, what they will and will not do. Judge only against the sheet. A character with very few lines can still be in character.

Answer with one JSON object and nothing else:
{"verdict": "in character" or "out of character", "because": "one sentence"}`;

export const readVerdict =
  <V extends string>(...allowed: V[]) =>
  (o: Record<string, unknown>): V | null => {
    const v = typeof o.verdict === "string" ? o.verdict.trim().toLowerCase() : "";
    return (allowed.find((a) => a === v) as V | undefined) ?? null;
  };
