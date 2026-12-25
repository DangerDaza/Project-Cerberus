// Word of you: what other people could have come to know of the player's
// character, as the server works it out and the story's page shows it.
//
// Everything here is plain data. The rules behind it are in
// server/rules/wordof.ts, and no AI is asked for any of it.

import { addDays, addHours, formatStoryTime, hasCome, isStoryDate } from "./time.ts";
import { REACH, type HappeningSeen, type HappeningSize } from "./world.ts";

/** How a thing reached someone: they are where it happened, in the same part of the world, tied to it by someone, or it was news for everyone. */
export type WordHow = "here" | "near" | "tie" | "wide";

/** How many hours the talk of one place takes to go round that place. */
export const WORD_HERE_HOURS = 1;

/** Whether a story has shown two people together before this scene. "unsure": none has, but a card or a note says they may well know each other. */
export type WordMet = "met" | "not" | "unsure";

/** One thing about the player's character that has reached someone. */
export interface WordHeard {
  /** The line of the world's dated list it is. */
  id: number;
  how: WordHow;
  what: string;
  where: string;
  /** Story time it happened. */
  when: string;
}

/** One person in the scene, and what they could know of the player's character from before it. */
export interface WordPerson {
  id: number;
  name: string;
  met: WordMet;
  /** The last scene before this one that had them both, when there was one. */
  last: { when: string; storyTitle: string; ownStory: boolean } | null;
  /** What has reached them, newest first. For someone met before, only what came since. */
  heard: WordHeard[];
  /** How many of the lines on the page they know because they were there, or were told. */
  firstHand: number;
}

/** One line of the world's dated list that is about the player's character. */
export interface WordLine {
  id: number;
  what: string;
  where: string;
  when: string;
  size: HappeningSize;
  seen: HappeningSeen;
  wide: boolean;
  /** Everyone on record as having been there, or told since, besides the player's character. */
  knownBy: string[];
  /** Empty when it happened in this story. */
  storyTitle: string;
  /** A big change that other stories have not let through. */
  held: boolean;
}

/** Something people know has happened, where nothing says it was the player's character. */
export interface WordUnnamed {
  id: number;
  /** What people know. */
  what: string;
  where: string;
  when: string;
}

/** The page "Word of you". Nothing sealed is in it, and nothing the player's character could not know of yet. */
export interface WordView {
  /** Whether the narrator is told any of this. */
  on: boolean;
  playerName: string;
  /** Where this story's clock stands. */
  clock: string;
  /** The people in the scene, besides the player's character. */
  here: WordPerson[];
  /** What anyone could come to hear, newest first. */
  about: WordLine[];
  /** What only those who were there know, newest first. */
  quiet: WordLine[];
  unnamed: WordUnnamed[];
  /** True when no place of the world has its part of the world written down, so that every place counts as near every other. */
  allNear: boolean;
}

/**
 * How far a line has got by now, in words. The same distances the news
 * between stories keeps to. Empty when the line has no date to count from.
 */
export function travels(line: Pick<WordLine, "when" | "wide" | "seen">, clock: string, playerName: string): string {
  if (line.seen === "witnessed") return "";
  if (!isStoryDate(line.when) || !isStoryDate(clock)) return "";
  const day = (at: string): string => formatStoryTime(at.slice(0, 10));
  const near = addHours(line.when, REACH.nearHours);
  const tie = addDays(line.when, REACH.tieDays);
  const wide = addDays(line.when, REACH.wideDays);
  const parts = [
    hasCome(near, clock) ? "It is the talk of the part of the world it happened in." : "So far it is known only where it happened.",
    hasCome(tie, clock) ? `Anyone who knows ${playerName} has had word of it, wherever they are.` : `Word of it reaches those who know ${playerName}, wherever they are, by ${day(tie)}.`,
  ];
  if (!line.wide) parts.push("Strangers further off never hear of it.");
  else parts.push(hasCome(wide, clock) ? "It is known everywhere." : `It is known everywhere by ${day(wide)}.`);
  return parts.join(" ");
}
