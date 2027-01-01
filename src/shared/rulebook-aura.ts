// A Paladin's Aura of Protection for the allies who stand in it (docs/rulebook.md R95).
//
// classes/paladin/paladin-class-features/level-6-aura-of-protection: "You radiate a protective, unseeable aura in a
// 10-foot Emanation that originates from you. The aura is inactive while you have the Incapacitated condition." "You
// and your allies in the aura gain a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1)."
// "If another Paladin is present, a creature can benefit from only one Aura of Protection at a time; the creature
// chooses which aura while in them."
//
// In a fight on a map the app sees who that is (docs/rulebook.md R221, src/server/rulebook/aura.ts): an ally is in it
// from the step that takes them near enough to the one that takes them out again. Outside a fight, in one on no map,
// and for whoever has no place on it, nobody can know who stands within 10 feet of a Paladin. The player says it, under
// the Paladin's Features, and the saying is kept on that use's line (`aura`): the newest line of the scene is how
// things stand. From there the app does the rest: the bonus on every saving throw it rolls for those allies, a Death
// Saving Throw among them, and what the aura keeps off them (Aura of Courage, Aura of Devotion;
// src/shared/rulebook-proof.ts has the Paladin's own).

import { signed } from "./rulebook-play.ts";
import type { Proof } from "./rulebook-proof.ts";

/** The uses that say who stands in the aura, and that nobody does. */
export const AURA = "aura";
export const AURA_CLEAR = "aura-clear";
/** Why neither is asked while the fight's map says it. */
export const AURA_MEASURED = "The app sees on the fight's map who stands in it.";

export const AURA_LEVEL = 6;
/** classes/paladin/paladin-class-features/level-18-aura-expansion: "Your Aura of Protection is now a 30-foot Emanation." */
export const AURA_WIDE_LEVEL = 18;
export const auraFeet = (level: number): number => (level >= AURA_WIDE_LEVEL ? 30 : 10);

/** "a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1)" */
export const auraBonus = (cha: number): number => Math.max(1, Math.floor((cha - 10) / 2));

/** An aura that is up: whose, what it adds, what it keeps off, and who stands in it besides the Paladin. */
export interface Aura {
  by: number;
  who: string;
  amount: number;
  /** Aura of Courage: nobody in it is Frightened. */
  courage: boolean;
  /** Aura of Devotion: nobody in it is Charmed. */
  devotion: boolean;
  in: readonly number[];
}

/** Who is said to stand in each Paladin's aura after these lines: the newest saying of each is the whole of it. */
export function auraNames(lines: readonly { use?: { personId: number; aura?: readonly number[] } }[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const l of lines) if (l.use?.aura) out.set(l.use.personId, [...l.use.aura]);
  return out;
}

/** The auras of others that someone stands in, the strongest first: "the creature chooses which aura", and the app chooses the one that adds most. */
const over = (auras: readonly Aura[], personId: number): Aura[] => auras.filter((a) => a.by !== personId && a.in.includes(personId)).sort((a, b) => b.amount - a.amount);

/**
 * What another's aura adds to a saving throw of theirs, and why. A Paladin whose own aura is up has the good of one
 * aura only: another's adds what it is stronger by, and nothing when it is not.
 */
export function auraPlus(auras: readonly Aura[], personId: number): { amount: number; why: string; who: string } | undefined {
  const [best] = over(auras, personId);
  if (!best) return undefined;
  const own = auras.find((a) => a.by === personId)?.amount ?? 0;
  if (best.amount <= own) return undefined;
  if (own > 0) return { amount: best.amount - own, who: best.who, why: `Aura of Protection (${best.who}'s, in place of their own): ${signed(best.amount - own)} more.` };
  return { amount: best.amount, who: best.who, why: `Aura of Protection (${best.who}): ${signed(best.amount)}.` };
}

/**
 * What standing in another's aura keeps off someone. "You and your allies have Immunity to the Frightened condition
 * while in your Aura of Protection. If a Frightened ally enters the aura, that condition has no effect on that ally
 * while there." The same of Charmed, for the Oath of Devotion. It is the Paladin's and not their own, so a card of
 * theirs waits it out.
 */
export function auraProof(auras: readonly Aura[], personId: number): Proof[] {
  const mine = over(auras, personId);
  const courage = mine.find((a) => a.courage);
  const devotion = mine.find((a) => a.devotion);
  return [
    ...(courage ? [{ key: "frightened", by: "Aura of Courage", when: `while they stand in ${courage.who}'s aura`, own: false }] : []),
    ...(devotion ? [{ key: "charmed", by: "Aura of Devotion", when: `while they stand in ${devotion.who}'s aura`, own: false }] : []),
  ];
}

/** Names as a sentence has them: "Sarah", "Sarah and Walter Brask", "Sarah, Walter Brask and Dawn Reyes". */
export const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
