// Playing by the rule book, the Full way: the spells of the first levels that change a blow struck with a weapon.
// Divine Favor adds to it; Shillelagh and True Strike have it made with the caster's spellcasting ability.
//
// Pure rules, each held against the spell's sentence in the book by tests/unit/rulebook-held.test.ts.

import type { Attack, DamagePart } from "./rulebook-attack.ts";
import { isMark } from "./rulebook-held.ts";
import { weaponOf } from "./rulebook-mastery.ts";
import type { CastingView } from "./rulebook-spells.ts";

/** spells/spell-descriptions/shillelagh: "A Club or Quarterstaff you are holding is imbued with nature's power." */
export const SHILLELAGH_WEAPONS: readonly string[] = ["Club", "Quarterstaff"];
export const isCudgel = (attack: Pick<Attack, "name">): boolean => SHILLELAGH_WEAPONS.includes(weaponOf(attack)?.name ?? "");

/** "The weapon's damage die becomes a d8", and "the damage die changes when you reach levels 5 (d10), 11 (d12), and 17 (2d6)". */
export const shillelaghDie = (level: number): { count: number; sides: number } =>
  level >= 17 ? { count: 2, sides: 6 } : level >= 11 ? { count: 1, sides: 12 } : level >= 5 ? { count: 1, sides: 10 } : { count: 1, sides: 8 };

/** spells/spell-descriptions/true-strike: "the attack deals extra Radiant damage when you reach levels 5 (1d6), 11 (2d6), and 17 (3d6)". */
export const trueStrikeDice = (level: number): number => (level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0);

/** spells/spell-descriptions/divine-favor: "your attacks with weapons deal an extra 1d4 Radiant damage on a hit". */
export const DIVINE_FAVOR: DamagePart = { count: 1, sides: 4, plus: 0, kind: "Radiant" };

/**
 * An attack made with another ability than the one its numbers were written with: what its bonus and the first of its
 * damage come to. `die` takes the place of the weapon's own.
 */
export function swungWith(attack: Pick<Attack, "bonus" | "damage">, used: number, now: number, die?: { count: number; sides: number }): { bonus: number; damage: DamagePart[] } {
  const by = now - used;
  return { bonus: attack.bonus + by, damage: attack.damage.map((d, i) => (i === 0 ? { ...d, ...(die ?? {}), plus: d.plus + by } : d)) };
}

/**
 * What the ticks beside an attack need to know of the attacker as a caster, read from what the play screen is given:
 * the spell they hold and whether the app knows whom it is on, the cantrip True Strike, and Shillelagh on their weapon.
 */
export function casterScene(caster: Pick<CastingView, "holding" | "on" | "cudgel" | "level" | "spells"> | undefined): { holding: string; markKnown: boolean; trueStrike: boolean; shillelagh: boolean; casterLevel?: number } {
  if (!caster) return { holding: "", markKnown: false, trueStrike: false, shillelagh: false };
  return {
    holding: caster.holding,
    markKnown: isMark(caster.holding) && (caster.on?.length ?? 0) > 0,
    trueStrike: caster.spells.some((s) => s.name === "True Strike"),
    shillelagh: caster.cudgel === true,
    casterLevel: caster.level,
  };
}
