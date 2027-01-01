// How two people get on: how well one knows the other, how far they trust
// them, and how much they like them. Three numbers from 1 to 10 for each side
// of a pair, moved by the code after each scene. The narrator is never told a
// number, only what it means for how someone acts.

export const MEASURES = ["knows", "trust", "liking"] as const;
export type Measure = (typeof MEASURES)[number];
export type Numbers = Record<Measure, number>;

export const MEASURE_LABEL: Record<Measure, string> = { knows: "Familiarity", trust: "Trust", liking: "Liking" };

export const LEAST = 1;
export const MOST = 10;
export const within = (n: number): number => Math.round(Math.min(MOST, Math.max(LEAST, n)) * 100) / 100;

/** How well someone knows another, in three steps. Each has its own short version of them. */
export const LEVELS = ["stranger", "familiar", "close"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { stranger: "Stranger", familiar: "Familiar", close: "Close" };

/** Stranger below 4, familiar from 4, close from 8. */
export const levelOf = (knows: number): Level => (knows >= 8 ? "close" : knows >= 4 ? "familiar" : "stranger");

/** How someone is with a stranger, with someone familiar and with someone close. Any of them may be empty. */
export type Manners = Record<Level, string>;
export const MAX_MANNER = 300;

/** What moved the numbers. */
export interface Step {
  id: number;
  /** Story time, which may be empty or words. */
  when: string;
  storyTitle: string;
  scene: number | null;
  /** How the scene went for them, 1 to 10, or null when nobody was asked. */
  score: number | null;
  byHand: boolean;
  /** What came out, in words. Empty when it was only the score. */
  why: string;
  /** Where the numbers stood after it. */
  after: Numbers;
}

export interface Grudge {
  id: number;
  text: string;
  when: string;
  /** The player has let it go. */
  over: boolean;
}

/** One side of a pair. */
export interface Side {
  /** Whose numbers these are. */
  personId: number;
  /** About whom. */
  toId: number;
  toName: string;
  now: Numbers;
  level: Level;
  /** Where they began, from what ties them. */
  start: Numbers;
  steps: Step[];
  grudges: Grudge[];
  /** What happened the last time they saw the other, when that is someone the player plays. */
  last: { text: string; when: string } | null;
}

export interface BetweenView {
  on: boolean;
  manners: Manners;
  sides: Side[];
  /** How a tag they have changes the speed, a line each. */
  speeds: string[];
  /** The others they could be given numbers for. */
  others: { id: number; name: string }[];
}

export interface BetweenTuning {
  on: boolean;
  /** The most a number moves after one scene, before a tag changes it. */
  step: number;
}

export const BETWEEN_START: BetweenTuning = { on: true, step: 1 };
export const STEP_LIMITS = { least: 0.25, most: 3, by: 0.25 } as const;

/** How a tag changes the speed. What is left out is 1. */
export interface Speed {
  knowsUp?: number;
  /** How fast others get to know them. */
  knownUp?: number;
  trustUp?: number;
  trustDown?: number;
  likingUp?: number;
  likingDown?: number;
  /** Grudges fade for them as anything else does. */
  grudgesFade?: boolean;
  /** Others' trust in them drops when something they hide comes out. */
  caught?: boolean;
  words: string;
}

const WARY: Speed = { trustUp: 0.5, trustDown: 2, words: "Trust climbs at half speed and drops twice as hard." };

/** By the name of the tag, in small letters. */
export const TAG_SPEEDS: Record<string, Speed> = {
  lonely: { likingUp: 3, words: "Liking climbs 3 times as fast. Trust stays as it is." },
  paranoid: WARY,
  suspicious: WARY,
  forgiving: { trustDown: 0.5, likingDown: 0.5, grudgesFade: true, words: "Drops are cut in half, and grudges fade." },
  smitten: { likingUp: 2, words: "Liking climbs twice as fast." },
  secretive: { knownUp: 0.5, words: "Others get to know them at half speed." },
  liar: { caught: true, words: "Others trust them less once something they hide comes out." },
};

export const speedOf = (tag: string): Speed | undefined => TAG_SPEEDS[tag.trim().toLowerCase()];
