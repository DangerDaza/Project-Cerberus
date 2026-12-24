// The world beyond the scene: the dated list of what has happened, the plots
// that move it, the big changes that wait for a yes, and the second story.
//
// Everything here is plain data that both the server and the screen read.

import type { Effort } from "./types.ts";

/** A big change is a death, a war, a destroyed place: something the rest of the world has to live with. */
export type HappeningSize = "small" | "big";
/** Open: anyone could come to know of it. Witnessed: only those who were there. */
export type HappeningSeen = "open" | "witnessed";
/** Only a happening that is true counts. A big one starts out waiting for a yes. */
export type HappeningState = "true" | "waiting" | "not_now" | "never";
export type HappeningFrom = "plot" | "story" | "hand";

/** One line of the world's dated list, as a screen is shown it. */
export interface Happening {
  id: number;
  what: string;
  who: string;
  where: string;
  /** Story time, "YYYY-MM-DDTHH:MM". */
  when: string;
  size: HappeningSize;
  seen: HappeningSeen;
  /** News for the whole world: a war, a ruler, a disaster. */
  wide: boolean;
  state: HappeningState;
  from: HappeningFrom;
  /** What caused it, in words. */
  cause: string;
  /** The story it happened in, when a story showed it. */
  storyId: number | null;
  storyTitle: string;
  plotId: number | null;
}

/** What is typed to add a line to the dated list by hand. */
export interface HappeningInput {
  what: string;
  who: string;
  where: string;
  when: string;
  size: HappeningSize;
  seen: HappeningSeen;
  wide: boolean;
  cause: string;
}

/** One move of a plot, written before it happens. */
export interface PlotStep {
  what: string;
  /** Empty means whoever is behind the plot. */
  who: string;
  /** Empty means where the plot is. */
  where: string;
  /** Days of story time after the step before it, or after the plot's start for the first. */
  afterDays: number;
  size: HappeningSize;
  seen: HappeningSeen;
  wide: boolean;
}

/** Where a plot stands. Waiting: its newest move is a big change nobody has answered yet. */
export type PlotState = "moving" | "waiting" | "stopped" | "done";

export interface Plot {
  id: number;
  title: string;
  who: string;
  wants: string;
  where: string;
  /** Story time its clock starts. */
  starts: string;
  steps: PlotStep[];
  /** How many of its steps have happened. */
  done: number;
  state: PlotState;
  /** Story time each step happened, or is due. Empty when it cannot be worked out yet. */
  dates: string[];
}

export interface PlotInput {
  title: string;
  who: string;
  wants: string;
  where: string;
  starts: string;
  steps: PlotStep[];
}

export const PLOT_LIMITS = { steps: 12, text: 400, afterDays: 365 };

/** What a world's page shows of how it has moved. Nothing sealed is in it. */
export interface WorldMoves {
  happenings: Happening[];
  plots: Plot[];
  /** Whether a story nobody may read yet is running in this world. */
  second: SecondNow | null;
}

/** The four answers to a big change. */
export type ChangeChoice = "let" | "change" | "not_now" | "never";

export const CHANGE_LABEL: Record<ChangeChoice, string> = {
  let: "Let it happen",
  change: "Change it",
  not_now: "Not now",
  never: "Never",
};

/** A big change that asks before it becomes true for this story. */
export interface ChangeAsk {
  id: number;
  what: string;
  who: string;
  where: string;
  when: string;
  /** What caused it. */
  cause: string;
  /** The stories it touches, by title. */
  touches: string[];
  /** How the player's character would come to hear of it. */
  hears: string;
  /** False for something another story has already played out: its words cannot be rewritten here. */
  canChange: boolean;
  answer: ChangeChoice | "";
  /** What it was rewritten to, when the answer was "change". */
  changedTo: string;
}

/** Something smaller that moved and has reached this story. */
export interface MovedLine {
  what: string;
  where: string;
  when: string;
  /** How it reaches the player's character. */
  how: string;
  /** Whether the story has told it yet. */
  told: boolean;
}

export interface ChangesView {
  waiting: ChangeAsk[];
  answered: ChangeAsk[];
  moved: MovedLine[];
}

/** The page of one story that lists them. */
export interface ChangesPage extends ChangesView {
  world: { id: string; name: string };
  story: { id: number; title: string };
}

/**
 * How long news takes, in story time. Starting numbers.
 * Close by: the same part of the world. A tie: it is about someone the
 * player's character knows. Wide: news for the whole world.
 */
export const REACH = { nearHours: 6, tieDays: 3, wideDays: 7 };

// ---- the second story ------------------------------------------------------------

/** The three pretend players. */
export type PretendKind = "wrecker" | "quiet" | "liar";

export const PRETEND_LABEL: Record<PretendKind, string> = {
  wrecker: "The wrecker",
  quiet: "The quiet one",
  liar: "The liar",
};

/** Which AI plays the pretend player. It should not be the narrator's. */
export interface PretendJob {
  enabled: boolean;
  /** null means "the same connection as the narrator". */
  connectionId: number | null;
  /** Empty means the connection's default model. */
  model: string;
  effort: Effort;
}

/** What a screen may know about a second story that is still sealed. */
export interface SecondNow {
  /** The story it keeps pace with. */
  followsStoryId: number;
  /** How many replies it has played. */
  replies: number;
  /** True while it is playing a scene right now. */
  playing: boolean;
  /** Why it stopped, when it did. */
  problem: string;
  /** True once everything has been opened. */
  opened: boolean;
}
