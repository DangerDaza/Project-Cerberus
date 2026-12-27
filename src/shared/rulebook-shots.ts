// Playing by the rule book, the Full way: a spell that throws several darts, rays or beams, each at a creature of its
// caster's choice.
//
// Pure rules. The book gives three such spells up to level 3, and each says the same two things: how many there are,
// and that they can all go at one creature or be shared out. A casting names its targets; someone named more than once
// gets one for each time, and what is left over goes round those named, in the order named.
//
// Every entry is held against the spell's sentences in the book by tests/unit/rulebook-shots.test.ts.

import type { DamageType } from "./rulebook-full.ts";

export interface Shots {
  /** What the book calls one of them. */
  one: "dart" | "ray" | "beam";
  /** How many there are at the spell's own level, or for a cantrip below level 5. */
  first: number;
  /** "One more dart for each spell slot level above" its own. */
  perSlot?: true;
  /** A cantrip's grow with its caster: one more at levels 5, 11 and 17. */
  byLevel?: true;
  /** It strikes with no roll at all, for these dice. */
  sure?: { count: number; sides: number; plus: number; kind: DamageType };
}

/** By the spell's name in the book. */
export const SPELL_SHOTS: Readonly<Record<string, Shots>> = {
  // "The spell creates two beams at level 5, three beams at level 11, and four beams at level 17. You can direct the
  // beams at the same target or at different ones. Make a separate attack roll for each beam."
  "Eldritch Blast": { one: "beam", first: 1, byLevel: true },
  // "You create three glowing darts of magical force. Each dart strikes a creature of your choice that you can see
  // within range. A dart deals 1d4 + 1 Force damage to its target." "The spell creates one more dart for each spell
  // slot level above 1."
  "Magic Missile": { one: "dart", first: 3, perSlot: true, sure: { count: 1, sides: 4, plus: 1, kind: "Force" } },
  // "You hurl three fiery rays. You can hurl them at one target within range or at several. Make a ranged spell attack
  // for each ray." "You create one additional ray for each spell slot level above 2."
  "Scorching Ray": { one: "ray", first: 3, perSlot: true },
};

export const spellShots = (name: string): Shots | undefined => SPELL_SHOTS[name];

/** How many of them one casting throws: by the spell slot it is cast with, or by its caster's level for a cantrip. */
export function shotCount(s: Shots, at: { level: number; slot: number; casterLevel: number }): number {
  const above = s.perSlot && at.level > 0 ? Math.max(0, at.slot - at.level) : 0;
  const tier = s.byLevel ? (at.casterLevel >= 17 ? 3 : at.casterLevel >= 11 ? 2 : at.casterLevel >= 5 ? 1 : 0) : 0;
  return s.first + above + tier;
}

/**
 * Who gets how many. `named` is the casting's targets as they were named: someone named more than once gets one for
 * each time, and what is left over goes round those named, one each, in the order named. More names than there are
 * to share is a problem; so is nobody.
 */
export function shareShots(count: number, named: readonly number[]): { to: { id: number; count: number }[] } | { problem: "none" | "many" } {
  if (named.length === 0) return { problem: "none" };
  if (named.length > count) return { problem: "many" };
  const to: { id: number; count: number }[] = [];
  for (const id of named) {
    const has = to.find((x) => x.id === id);
    if (has) has.count += 1;
    else to.push({ id, count: 1 });
  }
  for (let left = count - named.length, i = 0; left > 0; left -= 1, i += 1) to[i % to.length]!.count += 1;
  return { to };
}

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** "three darts", "one beam". */
export const shotsWords = (s: Shots, count: number): string => `${NUMBERS[count] ?? String(count)} ${s.one}${count === 1 ? "" : "s"}`;
