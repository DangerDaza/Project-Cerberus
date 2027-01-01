// Spells that end a condition on whoever they are cast on (docs/rulebook.md R121).
//
// A condition is on somebody two ways: a card of the world's, and what a line of the fight left on them until a turn
// comes round or a spell ends (src/shared/rulebook-lasting.ts). Such a spell ends both: the card is ended, and what
// the lines left is taken off. The spell that gave it is not ended: its caster goes on holding it, on nobody.
//
// None of the conditions here has something of another kind ride on it by a spell's own table. A spell added that
// ends Charmed has to take off what Hypnotic Pattern has ride on its charm as well, as a class feature that ends a
// condition does (`ridersOf`, src/server/rulebook/uses.ts).
//
// One casting ends one condition. With exactly one of the spell's conditions on them, that is the one; with several,
// the casting says which, and is refused until it does. With none, the spell is cast all the same, as the book lets
// it be, and its line says that it ended nothing.
//
// A spell that does more than end a condition (`more`; docs/rulebook.md R122) is in the table of what spells leave as
// well (src/shared/rulebook-spell-leaves.ts): cast on somebody who has nothing for it to end, it was not cast for
// nothing, and its line says only what it leaves.

import type { GivenCondition, GivenId } from "./rulebook-lasting.ts";

/** What such a spell can end: a condition, a level of Exhaustion, a curse, lowered scores of one ability, or a lowered Hit Point maximum. */
export type Endable = GivenCondition | "exhaustion" | "curse" | "scores" | "maximum";
/** What of that is no condition and no curse: what a hit took from them until a Long Rest, by what the lines keep it as (rulebook-lasting.ts; docs/rulebook.md R219). */
export const TAKEN: Readonly<Partial<Record<Endable, GivenId>>> = { scores: "drained", maximum: "hp-max" };

export interface SpellEnds {
  /** What it can end, in the order the spell's own words name them. */
  ends: readonly Endable[];
  /** Ending it is not all the spell does: with nothing to end, its line says nothing of that. */
  more?: true;
}

export const SPELL_ENDS: Readonly<Record<string, SpellEnds>> = {
  // spells/spell-descriptions/lesser-restoration: "You touch a creature and end one condition on it: Blinded,
  // Deafened, Paralyzed, or Poisoned."
  "Lesser Restoration": { ends: ["blinded", "deafened", "paralyzed", "poisoned"] },
  // spells/spell-descriptions/protection-from-poison: "You touch a creature and end the Poisoned condition on it."
  "Protection from Poison": { ends: ["poisoned"], more: true },
  // spells/spell-descriptions/greater-restoration: "You touch a creature and magically remove one of the following
  // effects from it": "1 Exhaustion level", "The Charmed or Petrified condition", "A curse", "Any reduction to one of
  // the target's ability scores", "Any reduction to the target's Hit Point maximum".
  "Greater Restoration": { ends: ["exhaustion", "charmed", "petrified", "curse", "scores", "maximum"] },
};

const byName = new Map(Object.entries(SPELL_ENDS).map(([name, e]) => [name.toLowerCase(), e]));

/** What a spell of this name ends; nothing for a spell that ends no condition. */
export const spellEnds = (name: string): SpellEnds | undefined => byName.get(name.trim().toLowerCase());

/** A condition by the book's name: "Poisoned". */
export const conditionWord = (key: string): string => (key === "scores" ? "A lowered score" : key === "maximum" ? "A lowered Hit Point maximum" : key ? `${key[0]!.toUpperCase()}${key.slice(1)}` : "");

/** How somebody is who has it on them: "Poisoned", "cursed". */
const isWord = (key: string): string => (key === "curse" ? "cursed" : key === "exhaustion" ? "worn out by Exhaustion" : key === "scores" ? "weakened" : key === "maximum" ? "drained of Hit Points" : conditionWord(key));

const list = (names: readonly string[], last: "and" | "or"): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${last} ${names[names.length - 1]}`);

/** What the casting ended on one of those it was cast on. */
export interface Ended {
  /** The condition that ended, by its key; "" when it ended nothing. */
  what: Endable | "";
  /** The condition the casting named, when they did not have it. */
  asked?: Endable;
}

/**
 * Which condition a casting ends: the one named, the only one of the spell's they have, or none. `problem` when
 * they have several and none was named, or when what was named is no condition the spell ends.
 */
export function endsWhich(spell: string, who: string, has: readonly string[], choice: string): { ended: Ended } | { problem: string } {
  const rule = spellEnds(spell);
  if (!rule) return { ended: { what: "" } };
  const on = rule.ends.filter((key) => has.includes(key));
  const named = choice.trim().toLowerCase();
  const asked = rule.ends.find((key) => key === named || conditionWord(key).toLowerCase() === named);
  if (named && !asked) return { problem: `${spell} ends one of these: ${list(rule.ends.map(conditionWord), "or")}.` };
  if (asked) return { ended: on.includes(asked) ? { what: asked } : { what: "", asked } };
  if (on.length > 1) return { problem: `${who} is ${list(on.map(isWord), "and")}: say which of them ${spell} ends.` };
  return { ended: { what: on[0] ?? "" } };
}

/** The sentence a casting's line says of it: "Sarah is no longer Poisoned." */
export function endedSays(spell: string, who: string, ended: Ended): string {
  if (ended.what === "exhaustion") return `A level of Exhaustion is lifted off ${who}.`;
  if (ended.what === "scores") return `${who} has back what was taken from their scores.`;
  if (ended.what === "maximum") return `${who} can be healed in full again.`;
  if (ended.what) return `${who} is no longer ${isWord(ended.what)}.`;
  const none = ended.asked ? `${who} is not ${isWord(ended.asked)}` : `${who} has none of ${list((spellEnds(spell)?.ends ?? []).map(conditionWord), "and")}`;
  return `${none}: no card and no line of the fight says so, and ${spell} ends nothing.`;
}

/**
 * A card that says the condition goes with it. The line that says so names the card, so that taking the line back makes
 * the card stand again (docs/rulebook.md R124).
 */
export const cardOff = (card: string, who: string): string => `The ${card.trim()} card is taken off ${who}.`;

/** The same in a few words, beside their name on the screen: "no longer Poisoned". */
export const endedShort = (ended: Ended): string => (ended.what === "exhaustion" ? "a level of Exhaustion less" : ended.what ? `no longer ${isWord(ended.what)}` : "nothing to end");

/** The form's words for a casting that names no condition. */
export const ENDS_ANY = "The one they have";

/** What the form says the app does with such a spell. */
export function endsKeeps(spell: string): string {
  const rule = spellEnds(spell);
  if (!rule) return "";
  if (rule.ends.includes("curse")) return "The app ends one thing on whoever it is cast on: a level of Exhaustion, the Charmed or the Petrified condition, a curse, or what a hit took from a score or from the Hit Point maximum. A card that says it is taken off them or goes down a level, and so is what a spell left on them. With more than one of these on them, say which. What was written lower on a sheet by hand is given back there by hand.";
  if (rule.ends.length === 1) return `The app ends the ${conditionWord(rule.ends[0]!)} condition on whoever it is cast on: a card of that name is taken off them, and so is what a line of the fight left on them.`;
  return `The app ends one condition on whoever it is cast on: ${list(rule.ends.map(conditionWord), "or")}. A card of that name is taken off them, and so is what a line of the fight left on them. With more than one of these on them, say which.`;
}
