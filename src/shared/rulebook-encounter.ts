// How hard a fight is, by the rule book's own sums.
//
// The book gives every stat block a Challenge Rating and a number of
// Experience Points (monsters/parts-of-a-stat-block/challenge-rating), and
// gives a way to tell how hard a fight will be from them
// (gameplay-toolbox/combat-encounters/combat-encounter-difficulty): each
// character has a budget of XP by their level, for a fight of low, moderate or
// high difficulty; the budgets of everyone in the party are added up; and the
// XP of the creatures they face is held against the sum.
//
// This file does those sums and nothing more. It decides nothing about the
// story: it says how the fight that has been set up reads by the book, so
// that how hard a fight is does not rest on the narrator's good will.

import { namedChoice } from "./rulebook-gm-choice.ts";
import type { Sheet } from "./rulebook-play.ts";

/** What a sheet keeps of a stat block's Challenge line: the rating as printed, and the XP it is worth. */
export interface Challenge {
  /** "0", "1/8", "1/4", "1/2", or a whole number up to 30. */
  rating: string;
  xp: number;
}

/** Every Challenge Rating the book uses, lowest first. */
export const CHALLENGE_RATINGS: readonly string[] = ["0", "1/8", "1/4", "1/2", ...Array.from({ length: 30 }, (_, i) => String(i + 1))];

/**
 * Experience Points by Challenge Rating
 * (monsters/parts-of-a-stat-block/challenge-rating/experience-points). The
 * book gives CR 0 as "0 or 10"; a stat block says which, and a rating picked
 * by hand starts at 10.
 */
export const XP_BY_RATING: Readonly<Record<string, number>> = {
  "0": 10,
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  "1": 200,
  "2": 450,
  "3": 700,
  "4": 1100,
  "5": 1800,
  "6": 2300,
  "7": 2900,
  "8": 3900,
  "9": 5000,
  "10": 5900,
  "11": 7200,
  "12": 8400,
  "13": 10000,
  "14": 11500,
  "15": 13000,
  "16": 15000,
  "17": 18000,
  "18": 20000,
  "19": 22000,
  "20": 25000,
  "21": 33000,
  "22": 41000,
  "23": 50000,
  "24": 62000,
  "25": 75000,
  "26": 90000,
  "27": 105000,
  "28": 120000,
  "29": 135000,
  "30": 155000,
};

/** The most XP a sheet may give one creature: more than the book's highest, with room for a lair. */
export const XP_MOST = 1_000_000;

/** A Challenge Rating as a number: "1/8" is 0.125. NaN for anything that is not one of the book's ratings. */
export function ratingValue(rating: string): number {
  if (!CHALLENGE_RATINGS.includes(rating)) return Number.NaN;
  const [top, under] = rating.split("/");
  return under ? Number(top) / Number(under) : Number(top);
}

/** Reads a sheet's Challenge line as it was sent in. Null when there is none; a message when it cannot be one. */
export function readChallenge(raw: unknown): { challenge: Challenge | null; error?: string } {
  if (raw === undefined || raw === null) return { challenge: null };
  const r = (typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rating = typeof r.rating === "string" ? r.rating.trim() : "";
  if (!CHALLENGE_RATINGS.includes(rating)) return { challenge: null, error: "A Challenge Rating is 0, 1/8, 1/4, 1/2 or a whole number from 1 to 30." };
  const xp = typeof r.xp === "number" ? r.xp : Number.NaN;
  if (!Number.isInteger(xp) || xp < 0 || xp > XP_MOST) return { challenge: null, error: `The XP a creature is worth should be a whole number from 0 to ${XP_MOST.toLocaleString("en-US")}.` };
  return { challenge: { rating, xp } };
}

// ---- the budget ----------------------------------------------------------------------

export type Difficulty = "low" | "moderate" | "high";

/**
 * XP Budget per Character: one row for each level from 1 to 20, as low,
 * moderate, high
 * (gameplay-toolbox/combat-encounters/combat-encounter-difficulty/step-2-determine-your-xp-budget).
 */
export const XP_BUDGET: readonly (readonly [number, number, number])[] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

export interface Budget {
  low: number;
  moderate: number;
  high: number;
}

const levelRow = (level: number): readonly [number, number, number] => XP_BUDGET[Math.min(20, Math.max(1, Math.round(level))) - 1]!;

/**
 * The budget of a party: each character's own row, added up. The book says to
 * multiply the row for the party's level by the number of characters; where
 * the characters are not all of one level, each one's own row is what that
 * comes to.
 */
export function budgetFor(levels: readonly number[]): Budget {
  const sum = (i: 0 | 1 | 2): number => levels.reduce((n, level) => n + levelRow(level)[i], 0);
  return { low: sum(0), moderate: sum(1), high: sum(2) };
}

// ---- reading a fight -----------------------------------------------------------------

/** One side's person, as the reading needs them: a level if they are a character, a Challenge line if they are a creature of the book's. */
export interface Sided {
  name: string;
  level: number | null;
  challenge: Challenge | null;
}

export interface Foe {
  name: string;
  rating: string;
  xp: number;
}

/**
 * How the fight reads. "low", "moderate" and "high" are the book's three
 * categories: the lowest whose budget the opponents' XP fits inside. "beyond"
 * is more than the budget for a fight of high difficulty.
 */
export type Reading = Difficulty | "beyond";

export interface Encounter {
  /** The level of each character counted, in the order given. */
  levels: number[];
  /** Those on the player's side who are not counted, by name: they have no level the app can read. */
  notCountedWith: string[];
  /** The opponents counted. */
  foes: Foe[];
  /** Opponents who are not counted, by name: their sheet has no Challenge Rating. */
  notCountedAgainst: string[];
  budget: Budget;
  /** The XP of the opponents counted, added up. */
  total: number;
  /** Null when there is nobody to count on one side or the other. */
  reading: Reading | null;
  /** What the book warns of in a fight made up like this one. */
  warnings: string[];
}

/**
 * A character's level, as far as a sheet tells it: the number of Hit Point
 * Dice, which the book gives one of for each level. A sheet taken from a stat
 * block has a Challenge Rating in place of a level, and anyone with no Hit
 * Point Dice has no level the app can read.
 */
export function levelOf(sheet: Sheet | undefined): number | null {
  if (!sheet || sheet.challenge) return null;
  const count = sheet.vitals?.hitDice?.count ?? 0;
  return count >= 1 ? Math.min(20, count) : null;
}

/** Someone as the reading needs them, from their sheet. */
export function sidedOf(name: string, sheet: Sheet | undefined): Sided {
  return { name, level: levelOf(sheet), challenge: sheet?.challenge ?? null };
}

const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The book's sums for the people on each side. */
export function readEncounter(withYou: readonly Sided[], againstYou: readonly Sided[]): Encounter {
  const levels: number[] = [];
  const notCountedWith: string[] = [];
  for (const p of withYou) {
    if (p.level === null) notCountedWith.push(p.name);
    else levels.push(p.level);
  }
  const foes: Foe[] = [];
  const notCountedAgainst: string[] = [];
  for (const p of againstYou) {
    const c = p.challenge;
    if (c) foes.push({ name: p.name, rating: c.rating, xp: c.xp });
    else notCountedAgainst.push(p.name);
  }
  const budget = budgetFor(levels);
  const total = foes.reduce((n, f) => n + f.xp, 0);
  const reading: Reading | null =
    levels.length === 0 || foes.length === 0 ? null : total <= budget.low ? "low" : total <= budget.moderate ? "moderate" : total <= budget.high ? "high" : "beyond";

  const warnings: string[] = [];
  if (levels.length > 0 && foes.length > 0) {
    // gameplay-toolbox/combat-encounters/troubleshooting/many-creatures
    if (foes.length > 2 * levels.length) {
      warnings.push("There are more than two opponents for each character. The book warns that a lucky streak on their side can then do more harm than the sums expect, most of all at level 1 or 2.");
    }
    // gameplay-toolbox/combat-encounters/troubleshooting/powerful-creatures
    const lowest = Math.min(...levels);
    const powerful = [...new Set(foes.filter((f) => ratingValue(f.rating) > lowest).map((f) => f.name))];
    if (powerful.length > 0) {
      warnings.push(
        `${listed(powerful)} ${powerful.length === 1 ? "has" : "have"} a Challenge Rating above level ${lowest}. The book warns that such a creature might take a character out of the fight with a single action.`,
      );
    }
    // gameplay-toolbox/combat-encounters/troubleshooting/cr-0-creatures
    const nothing = [...new Set(foes.filter((f) => f.xp === 0).map((f) => f.name))];
    if (nothing.length > 0) warnings.push(`${listed(nothing)} ${nothing.length === 1 ? "is" : "are"} worth 0 XP and ${nothing.length === 1 ? "adds" : "add"} nothing to the sum.`);
  }
  return { levels, notCountedWith, foes, notCountedAgainst, budget, total, reading, warnings };
}

const xpWords = (n: number): string => `${n.toLocaleString("en-US")} XP`;

const READING_WORDS: Record<Reading, string> = {
  low: "a fight of low difficulty",
  moderate: "a fight of moderate difficulty",
  high: "a fight of high difficulty",
  beyond: "harder than a fight of high difficulty",
};

/** What each of the book's categories means, in the book's own terms (step-1-choose-a-difficulty). */
export const READING_MEANS: Record<Reading, string> = {
  low: "The book expects one or two scary moments and no casualties.",
  moderate: "The book says it could go badly without healing: weaker characters might be taken out, and there is a slim chance someone dies.",
  high: "The book says it could be lethal for one or more characters, and takes smart tactics and maybe a little luck to survive.",
  beyond: "It is more than the book's budget for a fight that could already be lethal.",
};

const partyWords = (levels: readonly number[]): string => {
  const same = levels.every((l) => l === levels[0]);
  const count = `${levels.length} ${levels.length === 1 ? "character" : "characters"}`;
  return same ? `${count} of level ${levels[0]}` : `${count} of levels ${listed(levels.map(String))}`;
};

/** The reading in a sentence or two, for the screen. Never sent to the narrator. */
export function encounterWords(e: Encounter): string {
  if (e.foes.length === 0) {
    return e.notCountedAgainst.length > 0
      ? "By the rule book: nobody against you has a Challenge Rating on their sheet, so there is nothing for the book's sums to add up."
      : "By the rule book: nobody is against you yet.";
  }
  if (e.levels.length === 0) {
    return `By the rule book: the opponents come to ${xpWords(e.total)}, and nobody on your side has Hit Point Dice on their sheet, which is how the app knows a level. Without a level the book has no budget to hold that against.`;
  }
  const reading = e.reading!;
  return (
    `By the rule book this is ${READING_WORDS[reading]} for ${partyWords(e.levels)}: the opponents come to ${xpWords(e.total)}, ` +
    `against a budget of ${xpWords(e.budget.low)} for low, ${xpWords(e.budget.moderate)} for moderate and ${xpWords(e.budget.high)} for high. ${READING_MEANS[reading]}`
  );
}

/** Who was left out of the sums, in a sentence. Empty when nobody was. */
export function leftOutWords(e: Encounter): string {
  const parts: string[] = [];
  if (e.notCountedWith.length > 0 && e.levels.length > 0) {
    parts.push(`${listed(e.notCountedWith)} ${e.notCountedWith.length === 1 ? "is" : "are"} with you and not counted: the book's budget counts characters with a level.`);
  }
  if (e.notCountedAgainst.length > 0 && e.foes.length > 0) {
    parts.push(`${listed(e.notCountedAgainst)} ${e.notCountedAgainst.length === 1 ? "is" : "are"} against you and not counted: no Challenge Rating on their sheet.`);
  }
  return parts.join(" ");
}

// ---- opponents brought in from the book ----------------------------------------------

/** How many opponents can be brought in at once. */
export const OPPONENTS_MOST = 12;

/** What is asked for when opponents are brought in: a stat block of the book's, and how many of it. */
export interface OpponentsRequest {
  /** `choice`: what was picked of what the stat block leaves open (rulebook-gm-choice.ts). Left out, the app picks. */
  list: { id: string; count: number; choice?: string }[];
}

/** One line an AI read out of the story: a stat block of the book's, how many, and who in the story they stand for. */
export interface OpponentFilled {
  id: string;
  name: string;
  /** Null for the few stat blocks the book gives no Challenge Rating. */
  challenge: Challenge | null;
  count: number;
  /** Who in the story they stand for, in the AI's own few words. Empty when it gave none. */
  why: string;
}

/**
 * What "Fill in from the story" answers. Nothing is brought in by it: the
 * list goes onto the panel, where each line can be changed or left out.
 */
export interface OpponentsFilled {
  list: OpponentFilled[];
  /** Names the AI wrote that are no stat block of the book's. They are left out, and said. */
  missed: string[];
  /** Whether the AI named more than can be brought in at once, so that some were left out. */
  cut: boolean;
}

/** One line of the list of opponents about to be brought in, as the panel holds it. */
export interface PickedOpponent {
  id: string;
  name: string;
  /** Null for the few stat blocks the book gives no Challenge Rating: they are brought in, and not counted. */
  challenge: Challenge | null;
  count: number;
  /** Set on a line the AI filled in from the story: who they stand for, in its words. Empty when it gave none. */
  why?: string;
  /** What was picked of what the stat block leaves open (rulebook-gm-choice.ts). */
  choice?: string;
}

/** Names as a sentence reads them: "Bandit", "Bandit and Wolf", "Bandit, Wolf and Ogre". */
const named = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * The list once the AI's answer is in it. The lines it filled in before are
 * replaced by the new ones; lines picked by hand stay as they are, and a stat
 * block picked by hand is not filled in a second time. The whole is held to
 * what can be brought in at once, the hand's lines first.
 */
export function withFilled(picked: readonly PickedOpponent[], filled: OpponentsFilled): { list: PickedOpponent[]; kept: string[]; over: boolean } {
  const byHand = picked.filter((p) => p.why === undefined);
  const list: PickedOpponent[] = [...byHand];
  const kept: string[] = [];
  let room = OPPONENTS_MOST - byHand.reduce((n, p) => n + p.count, 0);
  let over = false;
  for (const f of filled.list) {
    if (byHand.some((p) => p.id === f.id)) {
      kept.push(f.name);
      continue;
    }
    const count = Math.min(f.count, Math.max(0, room));
    if (count < f.count) over = true;
    if (count < 1) continue;
    room -= count;
    const choice = namedChoice(f.id, f.why);
    list.push({ id: f.id, name: f.name, challenge: f.challenge, count, why: f.why, ...(choice ? { choice } : {}) });
  }
  return { list, kept, over };
}

/** What the panel says once the AI has answered. */
export function filledWords(filled: OpponentsFilled, kept: readonly string[], over: boolean): string {
  const parts: string[] = [];
  const none = filled.list.length === 0;
  if (none && filled.missed.length === 0) return "The AI found nobody to fight in the latest of the story. Look a stat block up by name below.";
  if (kept.length < filled.list.length) parts.push("Filled in from the latest of the story. Change a number or leave one out, then bring them in.");
  if (kept.length > 0) parts.push(`${named(kept)} ${kept.length === 1 ? "was" : "were"} on your list already and ${kept.length === 1 ? "is" : "are"} left as you set ${kept.length === 1 ? "it" : "them"}.`);
  if (filled.missed.length > 0) {
    parts.push(`The AI ${none ? "" : "also "}named ${named(filled.missed)}, which ${filled.missed.length === 1 ? "is no stat block" : "are no stat blocks"} of the rule book. Look for the nearest by name below.`);
  }
  if (filled.cut || over) parts.push(`At most ${OPPONENTS_MOST} can be brought in at once, so some were left out.`);
  return parts.join(" ");
}

/**
 * The names for `count` new creatures called `base`, in a world that already
 * has people by the names in `taken`: the plain name first if it is free,
 * then "Bandit 2", "Bandit 3" and so on, skipping any number in use.
 */
export function opponentNames(base: string, count: number, taken: readonly string[]): string[] {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  const names: string[] = [];
  for (let n = 1; names.length < count; n += 1) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (used.has(name.toLowerCase())) continue;
    used.add(name.toLowerCase());
    names.push(name);
  }
  return names;
}

/** A line of plain words about a creature from the book, for the narrator: "A bandit: medium or small humanoid." */
export function opponentSummary(name: string, sizes: readonly string[], type: string): string {
  const plain = name.toLowerCase();
  const article = /^[aeiou]/.test(plain) ? "An" : "A";
  const kind = [sizes.join(" or ").toLowerCase(), type.toLowerCase()].filter(Boolean).join(" ");
  return kind ? `${article} ${plain}: ${kind}.` : `${article} ${plain}.`;
}
