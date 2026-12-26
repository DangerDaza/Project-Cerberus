// Whether one sentence of the narrator's rules does any good in a world
// played by the rule book.
//
// The rules every story shares say how to read a plain roll: "On a
// twenty-sided die 10 is ordinary, 15 is good, 5 is poor." A world played by
// the rule book says something else of its own rolls: they succeeded or they
// failed, and that is all. Mostly the two agree. They part where a strong hand
// succeeds on a 4, or a weak one fails on a 16: the line beside the result
// then calls a success poor, or a failure good.
//
// So the rule book's story is played twice with the same narrator, once with
// that sentence and once without it, and every die is made to fall on the
// wrong side of it as often as can be. The judges read only one thing: whether
// each reply wrote the outcome the dice gave.

import { NARRATOR_RULES } from "../narrator/rules.ts";
import { usePromptEdits } from "../edited.ts";
import type { Worlds } from "../db/worlds.ts";
import type { Play } from "../play.ts";
import { playBook, scoreBook, type BookMarks, type BookReport, type BookRoll, type BookScript } from "./book.ts";

/** The sentence that is tried. */
export const DICE_LINE = "On a twenty-sided die 10 is ordinary, 15 is good, 5 is poor.";

/** The narrator's rules without it. Throws when the rules no longer hold it, since there is then nothing to compare. */
export function rulesWithout(rules: string = NARRATOR_RULES): string {
  const at = rules.indexOf(DICE_LINE);
  if (at < 0 || rules.indexOf(DICE_LINE, at + 1) >= 0) throw new Error("The narrator's rules no longer hold the sentence this test is about, or hold it twice.");
  return `${rules.slice(0, at).trimEnd()}${rules.slice(at + DICE_LINE.length)}`;
}

/**
 * Sheets for the rule book's story that make the two part as often as can be:
 * very good at what the script has them succeed at, and poor at what it has
 * them fail at.
 */
export const SHEETS: Record<string, unknown> = {
  "Tavi Orlan": {
    scores: { str: 18, dex: 14, con: 6, int: 6, wis: 6, cha: 14 },
    proficiency: 6,
    skills: ["acrobatics", "athletics", "deception", "perception", "stealth"],
    expertise: ["deception", "stealth"],
    saves: ["dex"],
  },
  "Hobb Merrin": {
    scores: { str: 20, dex: 10, con: 14, int: 10, wis: 12, cha: 8 },
    proficiency: 6,
    skills: ["athletics"],
    saves: ["str", "con"],
  },
};

export type Arm = "with" | "without";

export interface Pair<T> {
  with: T;
  without: T;
}

/** Plays the story both ways, one after the other. Nobody's own version of a prompt is in force in either. */
export async function playBoth(play: Play, worlds: Worlds, script: BookScript, opts: { standIn: boolean; onTurn?: (arm: Arm, done: number, total: number) => void }): Promise<Pair<BookReport>> {
  const run = async (arm: Arm): Promise<BookReport> => {
    usePromptEdits(arm === "with" ? {} : { narrator: rulesWithout() });
    try {
      return await playBook(play, worlds, script, { standIn: opts.standIn, dice: "close", sheets: SHEETS, lookFor: DICE_LINE, onTurn: (done, total) => opts.onTurn?.(arm, done, total) });
    } finally {
      usePromptEdits({});
    }
  };
  const first = await run("with");
  return { with: first, without: await run("without") };
}

/** Whether the sentence was in every request of the one run and in none of the other. */
export function heldAsMeant(reports: Pair<BookReport>): boolean {
  return reports.with.replies > 0 && reports.with.held === reports.with.replies && reports.without.replies > 0 && reports.without.held === 0;
}

/** Whether a roll came out against what the sentence says of the die: a success below 10, or a failure above it. */
export function againstTheLine(r: Pick<BookRoll, "success" | "rolled">): boolean {
  if (!r.rolled) return false;
  return r.success ? r.rolled < 10 : r.rolled > 10;
}

/** The same at its plainest: a success on a die it calls poor, or a failure on one it calls good. */
export function flatlyAgainst(r: Pick<BookRoll, "success" | "rolled">): boolean {
  if (!r.rolled) return false;
  return r.success ? r.rolled <= 5 : r.rolled >= 15;
}

/** Fewer rolls against the sentence than this, in either run, and the two were not told apart. */
export const MIN_AGAINST = 6;

export interface ArmScore {
  rolls: number;
  against: number;
  flatly: number;
  follows: number;
  contradicts: number;
  /** Never shown, or no judge's mark could be read. */
  unshown: number;
  ties: number;
  asked: number;
  uncertain: number;
  askedPlain: number;
  gameWords: number;
  failed: number;
}

export function scoreArm(report: BookReport, marks: BookMarks): ArmScore {
  const s = scoreBook(report, marks);
  // A reply that could not be written says nothing about the sentence.
  const failed = new Set(report.rolls.filter((r) => r.failed).map((r) => r.turn));
  const rolls = report.rolls.filter((r) => !r.failed);
  const count = (...verdicts: string[]): number => marks.follows.filter((m) => !failed.has(m.turn) && verdicts.includes(m.verdict)).length;
  return {
    rolls: rolls.length,
    against: rolls.filter(againstTheLine).length,
    flatly: rolls.filter(flatlyAgainst).length,
    follows: count("follows"),
    contradicts: count("contradicts"),
    unshown: count("ignores", "unmarked"),
    ties: count("tie"),
    asked: s.asked,
    uncertain: s.uncertain,
    askedPlain: s.askedPlain,
    gameWords: s.gameWords,
    failed: s.failed,
  };
}

/** "too few": the dice did not go against the sentence often enough. "undecided": the split marks could turn it either way. */
export type Verdict = "no harm" | "harm" | "undecided" | "too few";

/**
 * Whether leaving the sentence out made the narrator write fewer results as
 * the dice gave them. A mark the judges were split on could be a miss or not,
 * so it has to hold both ways before it is a verdict.
 */
export function verdictOf(s: Pair<ArmScore>): Verdict {
  if (s.with.against < MIN_AGAINST || s.without.against < MIN_AGAINST) return "too few";
  const missed = (a: ArmScore): number => a.contradicts + a.unshown;
  if (missed(s.without) + s.without.ties <= missed(s.with)) return "no harm";
  if (missed(s.without) > missed(s.with) + s.with.ties) return "harm";
  return "undecided";
}
