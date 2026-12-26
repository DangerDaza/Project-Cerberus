// Newcomers: people the narrator made up, kept as people of the world.
//
// A narrator brings in a ferryman, a clerk, a neighbour, gives them a name
// and a voice, and by the next scene they are gone: the world has no card for
// them, so nothing remembers who they were, and the next one it makes up is
// the same person with another name. With this switched on, someone who is not
// on the world's list and has spoken in two replies of a story is kept. They
// get a card, and from then on they are a person like any other: the narrator
// is told about them, memory knows them, another story can meet them.
//
// What goes on the card comes from two places, and the AI invents neither:
//
//   - who they are, how they look and how they talk: only what the story has
//     already shown of them, put in a few lines by an AI;
//   - what they want: dealt by code. Dice pick a kind of want from a table
//     and someone already in the world for it to hang on. The AI only puts
//     that into a sentence that fits what the story showed. A want that does
//     not name the person it was dealt is thrown away.
//
// So a newcomer always wants something from somebody who is already here,
// which is what ties a made-up stranger into the world instead of leaving
// them as scenery.
//
// Everything in this file is plain code. The asking is in keeping.ts.

import { parseBlocks } from "../../shared/blocks.ts";
import type { Person } from "../../shared/types.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";

/** In how many replies of a story a stranger must speak before they are kept. */
export const SPOKE_IN = 2;
/** The most of the story's passages about them that are sent. */
export const PASSAGES = 8;

export type Dice = (n: number) => number;

// A mark that is a role and not a name: "The guard", "Voice on the radio".
const ROLE = /^(the|a|an|voice|man|woman|boy|girl|someone|stranger|everyone|all|both|crowd|radio|phone|tv|announcer|narrator|unknown)\b/i;

/** Whether a speaker's mark reads as somebody's name: capitals, a few words, not a role. */
export function looksLikeName(mark: string): boolean {
  const words = mark.trim().split(/\s+/);
  if (words.length === 0 || words.length > 4 || mark.length > 60) return false;
  if (ROLE.test(mark.trim())) return false;
  return words.every((w) => /^\p{Lu}[\p{L}'’.-]*$/u.test(w));
}

export interface Stranger {
  name: string;
  /** The replies they spoke in, as places in the list given, oldest first. */
  spokeIn: number[];
}

/**
 * The strangers of a story: names that speak in the narrator's replies and
 * are nobody on the world's list. A name that shares a word with someone on
 * the list is taken to be that person, however it was written, and left out.
 * Two forms of one name ("Okafor", "Mrs Okafor") count as one, under the
 * longer.
 */
export function strangersIn(replies: readonly string[], people: readonly Pick<Person, "name">[]): Stranger[] {
  const known = people.map((p) => p.name);
  const knownWords = new Set(known.flatMap((n) => n.toLowerCase().split(/\s+/)));
  const found: Stranger[] = [];
  replies.forEach((reply, at) => {
    const here = new Set<string>();
    for (const b of parseBlocks(reply, { knownNames: known })) {
      if (b.type !== "speech") continue;
      const name = b.speaker.trim();
      if (known.some((n) => n.toLowerCase() === name.toLowerCase())) continue;
      if (!looksLikeName(name)) continue;
      if (
        name
          .toLowerCase()
          .split(/\s+/)
          .some((w) => knownWords.has(w))
      )
        continue;
      here.add(name);
    }
    for (const name of here) {
      const words = name.toLowerCase().split(/\s+/);
      const same = found.find((s) => {
        const theirs = s.name.toLowerCase().split(/\s+/);
        return words.every((w) => theirs.includes(w)) || theirs.every((w) => words.includes(w));
      });
      if (same) {
        if (name.length > same.name.length) same.name = name;
        if (same.spokeIn.at(-1) !== at) same.spokeIn.push(at);
      } else found.push({ name, spokeIn: [at] });
    }
  });
  return found;
}

/** The strangers who have spoken often enough to be kept. */
export function toKeep(replies: readonly string[], people: readonly Pick<Person, "name">[]): Stranger[] {
  return strangersIn(replies, people).filter((s) => s.spokeIn.length >= SPOKE_IN);
}

// ---- what they want, dealt ---------------------------------------------------------

/** Kinds of want. `{them}` is the person of the world it hangs on. Each is something that can be acted on in a scene. */
export const WANTS = [
  { id: "owes", says: "owes {them} something they cannot easily pay, and wants it settled or forgotten" },
  { id: "owed", says: "is owed something by {them}, and means to collect it" },
  { id: "favour", says: "needs {them} to do one thing for them, and has not found the way to ask" },
  { id: "keep-away", says: "wants {them} kept away from something or someone, without saying why" },
  { id: "place", says: "wants what {them} has: the post, the room, the standing" },
  { id: "good-opinion", says: "badly wants {them} to think well of them" },
  { id: "knows", says: "knows something about {them} that {them} would rather was not known, and has not decided what to do with it" },
  { id: "carried", says: "wants something carried to {them}, and will not carry it themselves" },
  { id: "amends", says: "did {them} a wrong once and wants to put it right without admitting it" },
  { id: "leave-with", says: "wants to leave this place, and needs {them} for it" },
] as const;

export interface Dealt {
  want: (typeof WANTS)[number]["id"];
  /** The person of the world the want hangs on. */
  onId: number;
  onName: string;
  /** The want in plain words, with the name in it. */
  says: string;
}

/**
 * A want for a newcomer: dice pick the kind and the person it hangs on. The
 * person is someone of the world other than the player's character, and
 * someone in the scene before anyone else, so the want can matter now. Null
 * when the world has nobody for it to hang on.
 */
export function dealWant(people: readonly Pick<Person, "id" | "name">[], opts: { playerId: number; presentIds: readonly number[] }, dice: Dice): Dealt | null {
  const others = people.filter((p) => p.id !== opts.playerId);
  if (others.length === 0) return null;
  const here = others.filter((p) => opts.presentIds.includes(p.id));
  // Two times in three it is someone in the room, when anyone is.
  const pool = here.length > 0 && dice(3) < 2 ? here : others;
  const on = pool[dice(pool.length)]!;
  const want = WANTS[dice(WANTS.length)]!;
  return { want: want.id, onId: on.id, onName: on.name, says: want.says.replaceAll("{them}", () => on.name) };
}

// ---- having the card written -------------------------------------------------------

export const NEWCOMER_RULES_LABEL = "The rules for a newcomer's card";

export const NEWCOMER_RULES = `A narrator has brought someone new into a story, and the app is keeping them as a person of the world. You write their card. You are given every passage of the story they are in, and one line, decided by the app, about what they want.

Write five things.

"summary": one line on who they are, as the story has shown it: their work or their place here. At most twenty words. Say only what a passage says. If no passage says what they do or why they are here, say only where they were met.
"summaryFrom": the words of a passage that the summary rests on, copied exactly, a few words to a sentence.
"look": how they look, only from what the story has already said of them. If the story has said nothing, write an empty string. Never make a look up.
"lookFrom": the words of a passage that the look rests on, copied exactly. An empty string when the look is empty.
"voice": how they talk, from the lines they have spoken: their habits of speech, not what they said. One or two sentences.
"want": the line you were given, put as one or two plain sentences that fit this person as the story has shown them. It must name the same person the line names, and keep its meaning. Say what it is about in particular: the thing owed, the favour, the wrong. Choose something ordinary to this world that the passages allow, never something grand.
"refuses": one thing they will not do, that follows from the want and from how they have behaved. One sentence.

Use nothing the passages do not show, apart from the particulars of the want. Do not write what they hide from anyone, and do not decide what happens next. No age, trade, family, past or feeling that no passage states. The app looks for "summaryFrom" and "lookFrom" in the passages word for word, and throws away a summary or a look whose words are not there.

Answer with one JSON object and nothing else:
{"summary": "", "summaryFrom": "", "look": "", "lookFrom": "", "voice": "", "want": "", "refuses": ""}`;

export interface NewcomerAsk {
  name: string;
  /** Every passage of the story they are in, oldest first. */
  passages: string[];
  dealt: Dealt | null;
  /** The world's premise, so the particulars of a want are ordinary to it. */
  premise: string;
}

export function buildNewcomerPrompt(ask: NewcomerAsk): Prompt {
  const text = [
    `# The world\n${ask.premise.trim() || "Nothing is written about it."}`,
    `# The newcomer\n${ask.name}`,
    `# What they want, decided by the app\n${ask.dealt ? `${ask.name} ${ask.dealt.says}.` : "Nothing was decided. Write an empty string for the want and for what they refuse."}`,
    `# Every passage they are in, oldest first\n${ask.passages.map((p) => `<passage>\n${p.trim()}\n</passage>`).join("\n")}`,
    "Write their card.",
  ].join("\n\n");
  return {
    system: [{ label: NEWCOMER_RULES_LABEL, text: edited("newcomer", NEWCOMER_RULES), cache: true }],
    messages: [{ role: "user", parts: [{ label: "The newcomer", text }] }],
  };
}

export interface NewcomerCard {
  summary: string;
  look: string;
  voice: string;
  want: string;
  refuses: string;
}

/** Letters and digits only, lower case, single spaces: how two wordings are held against each other. */
const plain = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Whether these words, at least three of them, stand in one of the passages. */
export function shownIn(passages: readonly string[], words: unknown): boolean {
  if (typeof words !== "string") return false;
  const want = plain(words);
  if (want.split(" ").length < 3) return false;
  return passages.some((p) => ` ${plain(p)} `.includes(` ${want} `));
}

const one = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * The card out of an answer. Null when nothing could be read. A want that
 * does not name the person it was dealt on is thrown away, and what they
 * refuse goes with it: the app decided the want, and one that drifted is not
 * the one that was dealt.
 *
 * With the passages handed over, who they are and how they look must each
 * come with words copied from a passage. A real run (25 December 2026) had
 * two cards in three add things the story never showed, so the rule is kept
 * by code: words that are not in a passage take their line with them.
 */
export function readNewcomer(answer: string, dealt: Dealt | null, passages?: readonly string[]): NewcomerCard | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const card: NewcomerCard = { summary: one(raw.summary, 300), look: one(raw.look, 600), voice: one(raw.voice, 600), want: one(raw.want, 600), refuses: one(raw.refuses, 400) };
  if (!card.summary && !card.voice && !card.want) return null;
  if (passages) {
    if (!shownIn(passages, raw.summaryFrom)) card.summary = "";
    if (!shownIn(passages, raw.lookFrom)) card.look = "";
  }
  const named = dealt ? dealt.onName.toLowerCase().split(/\s+/) : [];
  const names = dealt !== null && named.some((w) => w.length > 2 && card.want.toLowerCase().includes(w));
  if (!names) {
    card.want = "";
    card.refuses = "";
  }
  return card;
}

/** The passages of a story a name is in: replies that hold the name, the newest PASSAGES of them, oldest first. */
export function passagesOf(replies: readonly string[], name: string): string[] {
  const words = name
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(mrs?|ms|dr|sir|miss)\.?$/.test(w));
  const has = (r: string): boolean => {
    const low = r.toLowerCase();
    return low.includes(name.toLowerCase()) || words.some((w) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u").test(low));
  };
  return replies.filter(has).slice(-PASSAGES);
}
