// What an AI writes in a fight, and nothing else is: what the people beside
// the player answer when they are spoken to, and the short telling that stands
// for the fight once it is over. Every blow is rolled by the app.
//
// What each is asked, and how the answer is read. Asking is in fightask.ts.

import { OUTCOMES, type FightAnswer, type Outcome } from "../../shared/rulebook-fight.ts";
import type { Prompt } from "../ai/types.ts";
import { edited } from "../edited.ts";

export const TALK_RULES_LABEL = "The rules for talk in a fight";
export const FOUGHT_RULES_LABEL = "The rules for telling a fight in short";

export const TALK_RULES = `A fight is on in a story, and there is no time to talk. The player's character calls one short thing to the people fighting beside them, and you write what those people call back.

- One of them answers, or two when both have something to say. If the character spoke to somebody by name, that one answers.
- Each answer is one line said aloud in the middle of a fight: fifteen words at most, in that person's own way of speaking. It is about this moment and what was just said.
- Only the people under "Beside them" may answer. Never write for the player's character, for an enemy, or for someone who is not listed.
- Only what is said. Never what anyone does, and never how a blow falls: that is decided elsewhere. No numbers, and no words from a game.
- If they are told whom to go for and would do it, put that enemy's name in "target", exactly as it stands under "Against them". They may refuse, and say so, when it goes against who they are. In every other case leave "target" empty.

One JSON object and nothing else:
{"answers": [{"who": "their name", "says": "what they call back", "target": ""}]}`;

export const FOUGHT_RULES = `A fight in a story has just been played out blow by blow, and you write the short passage that will stand for it. Whoever carries the story on reads your passage and not the blows, so what matters has to be in it.

- Two to four sentences, eighty words at most. Plain prose, in the tense and the manner of the story you are shown.
- How it went, the one or two moments that turned it, how it ended, and who came out of it hurt, down or dead. Name everyone by name.
- If something said in the middle of it will matter afterwards, such as a promise, a threat or a secret, say so in a few words.
- Only what is in the lines you are given, and what the player says of the end. Add nobody, no wound, no word and no reason of your own.
- No numbers, no dice, no turns or rounds, and no words from a game: "badly hurt", never a count.
- End where the fight ends. Nothing about what anyone does next.

Answer with the passage alone.`;

// ---- talk ----------------------------------------------------------------------------

export interface TalkAsk {
  /** The player's character. */
  name: string;
  /** What they call out. */
  line: string;
  why: string;
  beside: { personId: number; name: string; who: string; voice: string; samples: string; refuses: string; words: string }[];
  against: { personId: number; name: string; words: string }[];
  /** What the people beside them must and cannot do for now. Empty when nothing is so. */
  conditions: string;
  /** The newest lines of the fight, oldest first. */
  lately: string[];
}

export const clipped = (text: string, most: number): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > most ? `${flat.slice(0, most - 1).trimEnd()}…` : flat;
};

export function buildTalkPrompt(ask: TalkAsk): Prompt {
  const beside = ask.beside.map((p) =>
    [
      `${p.name}: ${p.words}.`,
      p.who.trim() && `Who they are: ${clipped(p.who, 300)}`,
      p.voice.trim() && `How they talk: ${clipped(p.voice, 300)}`,
      p.samples.trim() && `Lines of theirs: ${clipped(p.samples, 300)}`,
      p.refuses.trim() && `What they will not do: ${clipped(p.refuses, 200)}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const text = [
    ask.why.trim() ? `# The fight\n${ask.why.trim()}` : "",
    `# Beside them\n${beside.join("\n\n")}`,
    `# Against them\n${ask.against.map((p) => `${p.name}: ${p.words}.`).join("\n") || "Nobody is left."}`,
    ask.conditions.trim(),
    ask.lately.length > 0 ? `# What just happened, newest last\n${ask.lately.join("\n")}` : "",
    `# ${ask.name}, the player's character, calls out\n${ask.line}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: TALK_RULES_LABEL, text: edited("fightTalk", TALK_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The fight", text }] }] };
}

/** The most words one answer keeps. The rules ask for fewer; an answer that runs on is cut where a sentence ends. */
const SAYS_MOST = 180;
const ANSWERS_MOST = 2;

function shortened(text: string): string {
  if (text.length <= SAYS_MOST) return text;
  const head = text.slice(0, SAYS_MOST);
  const end = Math.max(head.lastIndexOf("."), head.lastIndexOf("!"), head.lastIndexOf("?"));
  return end > 20 ? head.slice(0, end + 1) : `${head.slice(0, head.lastIndexOf(" "))}…`;
}

/** The answers out of what the AI wrote: at most two, each from somebody who stands beside the player. Empty when there are none to be read. */
export function readTalk(answer: string, ask: Pick<TalkAsk, "beside" | "against">): FightAnswer[] {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  let raw: unknown;
  try {
    raw = start >= 0 && end > start ? (JSON.parse(answer.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1")) as { answers?: unknown }).answers : undefined;
  } catch {
    raw = undefined;
  }
  if (!Array.isArray(raw)) return [];
  const named = <T extends { name: string }>(list: readonly T[], name: unknown): T | undefined => {
    if (typeof name !== "string") return undefined;
    const n = name.trim().toLowerCase();
    if (n === "") return undefined;
    return list.find((p) => p.name.toLowerCase() === n) ?? list.find((p) => p.name.toLowerCase().split(/\s+/)[0] === n);
  };
  const out: FightAnswer[] = [];
  for (const one of raw as unknown[]) {
    const o = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const who = named(ask.beside, o.who);
    if (!who || typeof o.says !== "string" || out.some((a) => a.personId === who.personId)) continue;
    const says = shortened(
      o.says
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^["“”]+|["“”]+$/g, "")
        .replace(/["“”]/g, "'"),
    );
    if (!says) continue;
    const target = named(ask.against, o.target);
    out.push({ personId: who.personId, who: who.name, says, ...(target ? { targetId: target.personId } : {}) });
    if (out.length === ANSWERS_MOST) break;
  }
  return out;
}

// ---- how it went ---------------------------------------------------------------------

export interface FoughtAsk {
  /** The player's character. */
  name: string;
  outcome: Outcome;
  /** What the player says of the end, in their own words. May be empty. */
  words: string;
  why: string;
  rounds: number;
  /** Everyone in it, and how they stand now, in words. */
  people: { name: string; side: "with" | "against"; own: boolean; words: string }[];
  /** The fight's own lines, oldest first. */
  lines: string[];
  /** The last of the story before it began, for its tense and manner. */
  before: string;
}

const LINES_MOST = 140;

const OUTCOME_WORDS: Record<Outcome, string> = {
  won: "The player's side won.",
  lost: "The player's side lost.",
  fled: "The player's side got away.",
  talked: "It was talked down: the fighting stopped by agreement.",
  stopped: "The fighting stopped, with nobody the winner.",
};

export function buildFoughtPrompt(ask: FoughtAsk): Prompt {
  const people = ask.people.map((p) => `${p.name} (${p.own ? "the player's character" : p.side === "with" ? "beside them" : "against them"}): ${p.words}.`);
  // Of a very long fight, how it began and the end of it.
  const lines = ask.lines.length > LINES_MOST ? [ask.lines[0]!, "(...)", ...ask.lines.slice(-(LINES_MOST - 1))] : ask.lines;
  const text = [
    ask.before.trim() ? `# The story just before, for its tense and manner\n${ask.before.trim()}` : "",
    `# The fight, oldest line first\n${ask.why.trim() ? `${ask.why.trim()}\n` : ""}${lines.join("\n")}`,
    `# How it ended\n${OUTCOME_WORDS[ask.outcome]}${ask.words.trim() ? `\nThe player says of the end: ${ask.words.trim()}` : ""}`,
    `# How everyone stands now\n${people.join("\n")}`,
    "Write the passage.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system: [{ label: FOUGHT_RULES_LABEL, text: edited("fightTold", FOUGHT_RULES), cache: true }], messages: [{ role: "user", parts: [{ label: "The fight", text }] }] };
}

const TOLD_MOST = 900;

/** The passage out of what the AI wrote, as one paragraph. Empty when it wrote none. */
export function readFought(answer: string): string {
  const text = answer
    .replace(/<[^>]*>/g, "")
    .replace(/^#+.*$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= TOLD_MOST) return text;
  const head = text.slice(0, TOLD_MOST);
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  return end > 0 ? head.slice(0, end + 1) : `${head.trimEnd()}…`;
}

/** The same told by the app itself, for when no AI answers: how it came out, and who is not unhurt. */
export function plainFought(ask: Pick<FoughtAsk, "name" | "outcome" | "words" | "why" | "people">): string {
  const beside = ask.people.filter((p) => p.side === "with" && !p.own).map((p) => p.name);
  const against = ask.people.filter((p) => p.side === "against").map((p) => p.name);
  const list = (names: string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
  const we = beside.length > 0 ? `${ask.name}, with ${list(beside)},` : ask.name;
  const how: Record<Outcome, string> = {
    won: "and won",
    lost: "and lost",
    fled: "and got away",
    talked: "until it was talked down",
    stopped: "until the fighting stopped",
  };
  const hurt = ask.people.filter((p) => p.words !== "unhurt").map((p) => `${p.name} is ${p.words}.`);
  const ending = ask.words.trim();
  return [`${we} fought ${list(against) || "them"} ${how[ask.outcome]}.`, ending && (/[.!?]$/.test(ending) ? ending : `${ending}.`), ...hurt].filter(Boolean).join(" ");
}

export const outcomeLabel = (o: Outcome): string => OUTCOMES.find((x) => x.id === o)?.label ?? "";
