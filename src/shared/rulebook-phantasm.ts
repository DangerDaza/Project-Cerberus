// The illusion of a Phantasmal Force (docs/rulebook.md R156).
//
// spells/spell-descriptions/phantasmal-force: "On each of your turns, such a phantasm can deal 2d8 Psychic damage to the
// target if it is in the phantasm's area or within 5 feet of the phantasm." The app keeps on whom it is, and the spell
// rolled again is that damage: once in each turn of its caster's, for nothing of the turn. Whether the illusion is of
// something that could hurt, and is near enough to, is its caster's to say by asking for it.

import type { DiceRoll } from "./types.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { SpellEffect } from "./rulebook-spells.ts";

export const PHANTASM = "Phantasmal Force";
export const isPhantasm = (name: string): boolean => name === PHANTASM;

/** The damage of the spell rolled again: no roll of theirs is asked for. */
export const PHANTASM_EFFECT: SpellEffect = {
  attack: null,
  save: null,
  half: false,
  when: "cast",
  damage: [{ count: 2, sides: 8, plus: 0, kind: "Psychic", mod: false }],
  heal: null,
  perSlot: null,
  cantrip: null,
};

/** On whom somebody's phantasm is now. */
export const phantasmOf = (on: readonly Given[], by: number): Given | undefined => on.find((g) => g.what === "phantasm" && g.by === by);

/** Whether somebody's phantasm hurt anybody since the turn that is on began: "On each of your turns" is once in each. */
export function struckAlready(lines: readonly (DiceRoll | null | undefined)[], casterId: number): boolean {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l?.fight && (l.fight.type === "start" || l.fight.type === "turn" || (l.fight.type === "leave" && l.fight.next !== ""))) return false;
    if (l?.cast?.how === "again" && l.cast.personId === casterId && isPhantasm(l.cast.spell)) return true;
  }
  return false;
}

export const PHANTASM_KEEPS =
  "On a failed saving throw they believe in the illusion while Phantasmal Force is held. If it is of something that could hurt them, its caster can have it deal 2d8 Psychic damage once in each of their own turns, for nothing of the turn. Whoever is under it can study it with their action: an Intelligence (Investigation) check against the caster's spell save DC sees through it, and the spell ends.";
