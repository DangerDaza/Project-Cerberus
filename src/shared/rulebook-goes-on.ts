// Spells that go on once they are cast, and strike again with a later action; and ending one before its time is up
// (docs/rulebook.md R246). Spoken by the server, which holds to them, and by the screens, which say so beforehand.

import type { Given } from "./rulebook-lasting.ts";

/** A spell that is cast once and strikes for as long as it lasts. */
export interface GoesOn {
  /** What it takes of a turn to strike with it again. */
  takes: "magic" | "bonus";
  /** It strikes again "on your later turns", and not in the turn it was cast in. */
  later?: true;
  /** From how far its caster strikes with it, as the book writes a range. Left out where it strikes from where it stands itself. */
  range?: string;
  /** Casting it strikes nobody: it is in their hand now, and the blow is an action of its own. */
  waits?: true;
  /** What the button that does it says, before the spell's name; and what its card says, under it. */
  press: string;
  card: string;
}

/** By name, each in the book's own words (spells/spell-descriptions). */
const GOES_ON: Readonly<Record<string, GoesOn>> = {
  // "Until the spell ends, you can take a Magic action to hurl fire at a creature or an object within 60 feet of you."
  "Produce Flame": { takes: "magic", range: "60 feet", waits: true, press: "Hurl", card: "Hurl it" },
  // "As a Magic action, you can make a melee spell attack with the fiery blade."
  "Flame Blade": { takes: "magic", range: "Touch", waits: true, press: "Strike with", card: "Strike with it" },
  // "Make a melee spell attack against one creature within reach." "Until the spell ends, you can make the attack again
  // on each of your turns as a Magic action, targeting the same creature or a different one."
  "Vampiric Touch": { takes: "magic", range: "Touch", press: "Strike again with", card: "Strike again" },
  // "As a Bonus Action on your later turns, you can move the force up to 20 feet and repeat the attack against a creature within 5 feet of it."
  "Spiritual Weapon": { takes: "bonus", later: true, press: "Strike again with", card: "Strike again" },
  // "On your later turns, you can take a Bonus Action to move the sword up to 30 feet to a spot you can see and repeat the attack"
  "Arcane Sword": { takes: "bonus", later: true, press: "Strike again with", card: "Strike again" },
  // "When you cast the spell and as a Bonus Action on your later turns, you can move the hand up to 60 feet and then cause one of the following effects"
  "Arcane Hand": { takes: "bonus", later: true, press: "Strike again with", card: "Strike again" },
  // "As a Bonus Action on your later turns, you can teleport the spirit to an unoccupied space you can see within 30
  // feet of the space it left and make the attack against a creature within 5 feet of it."
  "Conjure Fey": { takes: "bonus", later: true, press: "Strike again with", card: "Strike again" },
  // "Until the spell ends, you can take a Magic action to call down lightning in that way again, targeting the same point or a different one."
  "Call Lightning": { takes: "magic", press: "Call down", card: "Call it down" },
  // "Until the spell ends, you can take a Magic action to create a new Line of radiance."
  Sunbeam: { takes: "magic", press: "Shine", card: "Shine again" },
};

export const goesOn = (name: string): GoesOn | undefined => GOES_ON[name];
export const GOING_ON: readonly string[] = Object.keys(GOES_ON);

/** What striking with it again costs, in words. */
export const goesWords = (g: Pick<GoesOn, "takes" | "later">): string => `${g.takes === "bonus" ? "A Bonus Action" : "A Magic action"}${g.later ? ", on a later turn than the one it was cast in" : ""}.`;
/** What the form says of one that strikes nobody as it is cast. */
export const WAITS_KEEPS = "Nothing is rolled as it is cast: it is in their hand now. Striking with it is a Magic action, as often as they like while it lasts.";
export const laterWhy = (who: string, spell: string): string => `${who} cast ${spell} this turn, and it strikes again on a later one. Wait for their next turn.`;

// ---- what is in a hand ----------------------------------------------------------------------------

/**
 * Whether what was given is a fire somebody has in a hand, which that hand can do nothing else with. Flame Blade: "You
 * evoke a fiery blade in your free hand." Produce Flame: "A flickering flame appears in your hand and remains there for the duration."
 */
export const fireInHand = (g: Pick<Given, "what" | "source" | "cast">): boolean => g.what === "glows" && !!g.cast && goesOn(g.source)?.waits === true;
export const noHandFor = (who: string, spell: string): string => `${who} has no hand free, and ${spell} is held in one.`;
export const goneOut = (who: string, spell: string): string => `${who}'s ${spell} has gone out, so there is nothing to strike with. It has to be cast again.`;

// ---- ending a spell before its time ------------------------------------------------------------------

/** "1 round", "10 minutes", "8 hours", "7 days": a span of time, and nothing its caster has to concentrate on. */
const SPAN = /^(?:up to )?\d+ (?:round|minute|hour|day)s?\b/i;

/**
 * The spells of somebody's own that they can end now, the newest last. spells/casting-spells/duration: "While a
 * time-span spell that you cast is ongoing, you can dismiss it (no action required) if you don't have the Incapacitated
 * condition." One that is concentrated on is let go of instead, and one that lasts until it is dispelled is not one of these.
 */
export function endable(on: readonly Given[], by: number, durationOf: (spell: string) => string | undefined): string[] {
  const names = on.filter((g) => g.by === by && g.cast).map((g) => g.source);
  return [...new Set(names)].filter((n) => SPAN.test(durationOf(n) ?? ""));
}
export const dismissSays = (who: string, spell: string): string => `${who} lets ${spell} end.`;
