// Material to start a world from: what is suggested, and what the player
// keeps of it. Nothing here is saved until the player has picked it.

import type { Luck } from "./rules.ts";

export const SEED_LIMITS = { line: 1200, people: 4, places: 4, knives: 4, cards: 4, plots: 2, steps: 3 };

export interface SeedPerson {
  name: string;
  summary: string;
  look: string;
  voice: string;
  want: string;
  refuses: string;
}

export interface SeedPlace {
  name: string;
  description: string;
  area: string;
}

/** One true thing about someone that could be turned against them. `on` is a name: of someone suggested beside it, or of someone the world already has. */
export interface SeedKnife {
  on: string;
  text: string;
}

export interface SeedCard {
  luck: Luck;
  text: string;
}

export interface SeedPlot {
  title: string;
  who: string;
  wants: string;
  where: string;
  steps: { what: string; afterDays: number }[];
}

export interface SeedSuggestions {
  people: SeedPerson[];
  places: SeedPlace[];
  knives: SeedKnife[];
  cards: SeedCard[];
  /** Empty unless a first day was given: a plot's steps are counted in days from it. */
  plots: SeedPlot[];
}

export interface SeedAnswer {
  suggestions: SeedSuggestions;
  /** How many requests were made to an AI for this. Always one. */
  requests: number;
}

/** What the player ticked, sent back whole: the words may have been changed on the screen. */
export interface SeedKeep extends SeedSuggestions {
  /** The day plots count from. Needed only when a plot is kept. */
  starts: string;
}

export interface SeedKept {
  people: number;
  places: number;
  knives: number;
  cards: number;
  plots: number;
  /** What was picked and could not be added, each with why, in a sentence. */
  leftOut: string[];
  /** The same pieces by their place in the lists that were sent, so that the screen can keep them to try again. */
  missed: { kind: keyof SeedSuggestions; at: number }[];
}

export const seedCount = (s: SeedSuggestions): number => s.people.length + s.places.length + s.knives.length + s.cards.length + s.plots.length;
