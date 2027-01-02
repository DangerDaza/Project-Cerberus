// What Dispel Evil and Good does for whoever holds it (docs/rulebook.md R283): creatures of five kinds strike at them
// with Disadvantage, and two Magic actions of its own end it early, one that frees somebody from such a creature and
// one that sends such a creature home.
//
// Pure. src/server/rulebook/dismiss.ts does the two.

import type { CreatureKind } from "./rulebook-kind.ts";
import type { Given } from "./rulebook-lasting.ts";

export const DISPEL_EVIL = "Dispel Evil and Good";

/** spells/spell-descriptions/dispel-evil-and-good: "For the duration, Celestials, Elementals, Fey, Fiends, and Undead have Disadvantage on attack rolls against you." */
export const DISPEL_KINDS: readonly CreatureKind[] = ["Celestial", "Elemental", "Fey", "Fiend", "Undead"];
export const isOfThose = (kind: string | undefined): boolean => kind !== undefined && (DISPEL_KINDS as readonly string[]).includes(kind);

/** What the form says the app keeps of it. */
export const DISPEL_KEEPS =
  "While Dispel Evil and Good is held, for a minute at most, attack rolls of Celestials, Elementals, Fey, Fiends and Undead against its caster have Disadvantage. Among the caster's features stand Break Enchantment and Dismissal, a Magic action each: either ends the spell.";

/** What its two functions are called, and what the book says of them. */
export const BREAK = "Break Enchantment";
export const BREAK_TEXT = "As a Magic action, you touch a creature that is possessed by or has the Charmed or Frightened condition from one or more creatures of the types above. The target is no longer possessed, Charmed, or Frightened by such creatures.";
export const DISMISS = "Dismissal";
export const DISMISS_TEXT = "As a Magic action, you target one creature you can see within 5 feet of you that has one of the creature types above. The target must succeed on a Charisma saving throw or be sent back to its home plane if it isn’t there already. If they aren’t on their home plane, Undead are sent to the Shadowfell, and Fey are sent to the Feywild.";
export const DISMISS_FEET = 5;

/** The spell as somebody has it on themselves now, or nothing. Its `amount` is the spell save DC it was cast with. */
export const dispelOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "shunned" && g.personId === personId && g.by === personId && g.source === DISPEL_EVIL);

/** What Break Enchantment ends. */
const HOLDS: readonly string[] = ["possessed", "charmed", "frightened"];
/** What such creatures have on somebody of the three, by what each of them left. `kindOf` says what kind of creature somebody is. */
export const heldByThose = (on: readonly Given[], personId: number, kindOf: (personId: number) => string | undefined): Given[] =>
  on.filter((g) => g.personId === personId && g.by !== personId && HOLDS.includes(g.what) && isOfThose(kindOf(g.by)));

// ---- in words ------------------------------------------------------------------------------------

const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`);
export const breaksSays = (who: string, from: readonly string[]): string => `${who} is free of what ${listed(from)} had over them.`;
export const nothingHolds = (who: string): string => `${who} is neither possessed by a Celestial, an Elemental, a Fey, a Fiend or an Undead, nor Charmed or Frightened by one.`;
/** Where it is sent: "Undead are sent to the Shadowfell, and Fey are sent to the Feywild." */
const homeOf = (kind: string): string => (kind === "Undead" ? "to the Shadowfell" : kind === "Fey" ? "to the Feywild" : "back to the plane it comes from");
export const dismissedSays = (who: string, kind: string): string => `${who} is sent ${homeOf(kind)}.`;
export const staysSays = (who: string): string => `${who} holds on, and stays.`;
export const notOfThose = (who: string): string => `${who} is no Celestial, Elemental, Fey, Fiend or Undead.`;
