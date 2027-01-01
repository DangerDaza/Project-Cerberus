// Sibyl: an AI inside the app that makes things in a world for the player,
// when the player asks. What she writes is a list of suggested changes, drawn
// as cards. Nothing reaches the world until the player keeps a card, and what
// was kept can be taken back.
//
// Everything here is shared by the server and the screen.

import type { LoreKnown } from "./lore.ts";
import type { Effort } from "./types.ts";

export const SIBYL_LIMITS = {
  /** The longest thing a player may ask in one go. */
  ask: 6000,
  /** How much of the talk is kept. */
  turns: 60,
  /** How many kept lots can still be taken back. */
  lots: 20,
  /** The most suggestions out of one answer. */
  changes: 40,
  /** How many times she may look something up before she has to answer. */
  looks: 4,
} as const;

/** Which AI Sibyl is. */
export interface SibylJob {
  /** null means "the same connection as the narrator". */
  connectionId: number | null;
  /** Empty means the narrator's model when the connection is shared, otherwise the connection's default. */
  model: string;
  effort: Effort;
}

export type SibylKind = "make_book" | "change_book" | "delete_book" | "make_entry" | "change_entry" | "delete_entry" | "make_person" | "change_person" | "delete_person" | "make_place" | "change_place" | "delete_place" | "change_setting";

/**
 * waiting: suggested, and nothing of it is in the world.
 * kept: in the world. undone: it was kept, and taken back.
 * passed: the player wanted none of it. replaced: she wrote it anew further down.
 */
export type SibylState = "waiting" | "kept" | "undone" | "passed" | "replaced";

/** One line of a card: what it was, where there was something, and what it would be. */
export interface SibylRow {
  label: string;
  was: string | null;
  now: string;
}

/** One line of a person or a place that can be changed in a card. */
export interface SibylWords {
  key: string;
  label: string;
  value: string;
  /** A box of several lines, rather than one. */
  long: boolean;
}

/** What a setting would be set to, and what else the page offers for it: a list, or whole numbers between two. */
export interface SibylSetting {
  value: string;
  options?: [value: string, words: string][];
  min?: number;
  max?: number;
  unit?: string;
  /** Two such numbers, the least and the most, written "40 to 90". */
  range?: true;
}

/** What of a suggestion the player can change before keeping it. Only what is given is changed. */
export interface SibylEdit {
  name?: string;
  title?: string;
  text?: string;
  keys?: string[];
  always?: boolean;
  known?: LoreKnown;
  knowerIds?: number[];
  /** For a person or a place: its lines. */
  words?: SibylWords[];
  setting?: SibylSetting;
}

export interface SibylCard {
  id: string;
  kind: SibylKind;
  state: SibylState;
  /** What it makes, changes or deletes, by name. */
  title: string;
  /** The book it goes in, for an entry. */
  book: string;
  rows: SibylRow[];
  /** Something to know before keeping it. */
  note: string;
  /** Why it can't be kept as things stand now. Empty when it can. */
  stuck: string;
  /** The card of the new book an entry waits for. Keeping the entry makes that book too. */
  needs: string | null;
  /** How the thing it changes stood when this card was drawn, so that a later change by hand is noticed. */
  stamp: string;
  /** What the player may change in it first. Null where there is nothing to. */
  edit: SibylEdit | null;
  /** Where the kept thing is, for a link to it. */
  at: { bookId: number; entryId: number | null } | { page: "people" | "places" | "about" } | { part: string } | null;
}

/** What was kept with one press. It is taken back as one, too. */
export interface SibylLot {
  id: number;
  cards: string[];
  state: "kept" | "undone" | "old";
}

export interface SibylTurn {
  id: number;
  from: "you" | "sibyl";
  text: string;
  cards: SibylCard[];
  /** What she tried to suggest and the app would not have, each with why. */
  refused: string[];
  lots: SibylLot[];
  /** Parts of Settings she points to, by id. */
  parts: string[];
  /** Set when the request failed: what went wrong, in plain words. */
  trouble: string;
}

export interface SibylView {
  world: { id: string; name: string };
  turns: SibylTurn[];
  /** She is being asked right now. */
  busy: boolean;
  /** Whether any AI is set up for her. */
  ready: boolean;
  people: { id: number; name: string }[];
}

/** Something that was changed by hand after it was kept, so taking it back would lose that. */
export interface SibylClash {
  title: string;
  /** How it stands now, and what taking it back would make of it. */
  now: string;
  back: string;
}

export interface SibylUndone {
  view: SibylView;
  /** When there are any, nothing was taken back yet: the player is asked first. */
  clashes: SibylClash[];
  /** What was left alone, and why. */
  left: string[];
}

export const SIBYL_STATE_WORDS: Record<SibylState, string> = {
  waiting: "Not in your world yet",
  kept: "Kept",
  undone: "Taken back",
  passed: "Passed over",
  replaced: "Written anew below",
};
