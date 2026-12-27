// Opponents filled in from the story.
//
// "Opponents from the rule book" has the player look each stat block up by
// name and say how many. When the story has just said who is there ("three
// men with cudgels step out of the trees"), that is the player doing by hand
// what the story already settled. Here an AI reads the latest of the story
// once, when the player presses the button, and names which of the book's
// stat blocks stand for whoever the player's character is up against, and how
// many of each. Its answer fills the panel's list. Nobody is brought in by
// it: the player changes the list as they like and presses the same button
// as ever to bring them in.
//
// The AI is told nothing the player has not been shown: the story as it
// stands on their screen and who is in the scene. So a line of its answer can
// never give away what is hidden.
//
// Two things are done by code and not left to the AI. It is handed the name
// of every stat block the book has, and a name that is not one of them is
// thrown away and said. And the numbers are held to what can be brought in
// at once.
//
// This file is pure: what is asked, and how the answer is read. The request
// itself is in filling.ts.

import type { CreatureEntry } from "../../shared/rulebook.ts";
import { OPPONENTS_MOST, type Challenge, type OpponentFilled, type OpponentsFilled } from "../../shared/rulebook-encounter.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";

export const FILL_RULES_LABEL = "The rules for opponents from the story";
export const FILL_LIST_LABEL = "The rule book's stat blocks";

// The stat blocks named as examples are the book's own. The people in the
// examples are in no world that ships with the app and in no test story.
export const FILL_RULES = `Someone is playing a text story by the rules of a tabletop game. A storyteller describes the world and plays everyone else; the player writes what one character says, does or tries. A fight is beginning, and the player wants whoever their character is up against set out from the game's rule book, so that each of them has numbers to fight with.

You are given the latest of the story, who is in the scene already, and the name of every stat block the rule book has. Say which stat blocks to bring in, and how many of each.

Who to bring in:
- Whoever the story shows to be here now and against the player's character: attacking them, threatening them, hunting them, or plainly about to. Go by the newest part of the story. Someone who has left, fled, died, given up or made peace is not here.
- Nobody the story has not shown. No reinforcements, no leader waiting out of sight, nothing that would make the fight fairer or harder than the story has it.
- Nobody listed as in the scene already: they have their numbers. Nobody who is on the character's side, and never the character.
- If the story shows nobody to fight, bring in nobody.

Which stat block:
- A name from the list, written exactly as the list writes it. Nothing else can be brought in.
- Where the list has the very thing the story names, use that. Where it does not, use the one nearest in kind and in how dangerous the story makes them out to be: a street thug might be a Bandit or a Tough, a soldier at a gate a Guard. The number after "CR" says how dangerous a stat block is: the higher, the worse.
- One line of your answer for each stat block. Several of one kind share a line.

How many:
- The number the story gives. Where it gives words and no number, the fewest those words allow: "a pair" is 2, "a few" is 3.
- No more than ${OPPONENTS_MOST} in all.

For each line, say in a few words who in the story they stand for.

Answer with one JSON object and nothing else:
{"opponents": [{"name": "a name from the list", "count": 2, "for": "the two men at the door"}]}
With nobody to bring in: {"opponents": []}`;

/** How many of the newest messages the AI is shown word for word. */
export const FILL_SEEN = 8;
/** How much of one message it is shown, counted from its end: the end is where things stand. */
export const FILL_TEXT = 6000;
/** How long a line's "who they stand for" may be. */
export const FILL_WHY = 120;
/** How many names that are no stat block are told back. */
export const FILL_MISSED = 6;

export interface FillAsk {
  /** The player's own character, by name. */
  player: string;
  /** Everyone else in the scene now, by name. */
  present: string[];
  /** The story as the player has seen it, oldest first. */
  seen: { from: "you" | "story"; text: string }[];
}

/** One line of the list the AI picks from: the name, what kind of creature it is, and its Challenge Rating. */
export function statBlockLine(c: CreatureEntry): string {
  return `- ${c.name} (${c.type || "creature"}, CR ${c.challenge.rating ?? "none"})`;
}

/** Every stat block the book has, as the AI is handed them. The same from press to press, so it is re-read at the cheap rate. */
export function statBlockList(creatures: readonly CreatureEntry[]): string {
  return [
    "Every stat block the rule book has, one to a line: its name, then what kind of creature it is and how dangerous it is.",
    ...creatures.map(statBlockLine),
  ].join("\n");
}

/** Everything the AI is told of the story. */
export function fillStory(ask: FillAsk): string {
  const seen = ask.seen
    .slice(-FILL_SEEN)
    .map((m) => {
      const text = m.text.trim().slice(-FILL_TEXT);
      return m.from === "you" ? `<player>\n${text}\n</player>` : `<storyteller>\n${text}\n</storyteller>`;
    })
    .join("\n");
  return [
    `# The player's character\n${ask.player.trim() || "Not named."}`,
    `# In the scene already\n${ask.present.length > 0 ? ask.present.join(", ") : "Nobody else."}`,
    `# The latest of the story, newest last\n${seen || "Nothing yet."}`,
  ].join("\n\n");
}

export function buildFillPrompt(ask: FillAsk, creatures: readonly CreatureEntry[]): Prompt {
  return {
    system: [
      { label: FILL_RULES_LABEL, text: edited("opponents", FILL_RULES) },
      { label: FILL_LIST_LABEL, text: statBlockList(creatures), cache: true },
    ],
    messages: [{ role: "user", parts: [{ label: "The latest of the story", text: `${fillStory(ask)}\n\nSay which stat blocks to bring in, and how many of each.` }] }],
  };
}

/** A name as it is compared: small letters, no accents, one kind of apostrophe, and nothing else but letters and figures. */
export function foldName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .trim();
}

/** A folded name, and what it would be were its last word written for one and not for many: "bandits" is a Bandit, "wolves" a Wolf. */
function asOne(folded: string): string[] {
  const out = [folded];
  const ends: [RegExp, string][] = [
    [/ies$/, "y"],
    [/ves$/, "f"],
    [/ves$/, "fe"],
    [/men$/, "man"],
    [/es$/, ""],
    [/s$/, ""],
  ];
  for (const [end, put] of ends) if (end.test(folded)) out.push(folded.replace(end, put));
  return out;
}

const one = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The object an answer holds, whether or not it came inside a fence. Null when there is none. */
function objectIn(answer: string): Record<string, unknown> | null {
  const from = answer.indexOf("{");
  const to = answer.lastIndexOf("}");
  if (from < 0 || to <= from) return null;
  try {
    const v: unknown = JSON.parse(answer.slice(from, to + 1).replace(/,\s*([}\]])/g, "$1"));
    if (typeof v === "object" && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    // Not something that can be read.
  }
  return null;
}

/**
 * The opponents out of an answer. Null when nothing could be read at all; an
 * answer that names nobody is read, and is an empty list.
 *
 * A name is held against the book's own: one that is no stat block is left
 * out and told back. The same stat block named twice is one line. A count
 * that is no number is 1, and one below 1 leaves its line out. Past what can
 * be brought in at once the rest is left out, and that is said too.
 */
export function readFill(answer: string, creatures: readonly CreatureEntry[]): OpponentsFilled | null {
  const o = objectIn(answer);
  if (!o || !Array.isArray(o.opponents)) return null;
  const byName = new Map(creatures.map((c) => [foldName(c.name), c]));

  const list: OpponentFilled[] = [];
  const missed: string[] = [];
  let total = 0;
  let cut = false;
  for (const raw of o.opponents as unknown[]) {
    const line = typeof raw === "string" ? { name: raw } : typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
    if (!line) continue;
    const written = one(line.name, 60);
    if (!written) continue;
    const given = line.count === undefined || line.count === null || line.count === "" ? 1 : Math.round(Number(line.count));
    const count = Number.isFinite(given) ? given : 1;
    if (count < 1) continue;
    const entry = asOne(foldName(written))
      .map((n) => byName.get(n))
      .find((c) => c !== undefined);
    if (!entry) {
      if (missed.length < FILL_MISSED && !missed.some((m) => foldName(m) === foldName(written))) missed.push(written);
      continue;
    }
    const room = OPPONENTS_MOST - total;
    if (count > room) cut = true;
    const taken = Math.min(count, room);
    if (taken < 1) continue;
    total += taken;
    const why = one(line.for ?? line.why, FILL_WHY);
    const already = list.find((l) => l.id === entry.id);
    if (already) {
      already.count += taken;
      if (why && !already.why) already.why = why;
      continue;
    }
    const c = entry.challenge;
    const challenge: Challenge | null = c.rating !== undefined && c.xp !== undefined ? { rating: c.rating, xp: c.xp } : null;
    list.push({ id: entry.id, name: entry.name, challenge, count: taken, why });
  }
  return { list, missed, cut };
}
