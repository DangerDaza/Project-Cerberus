// Playing by the rule book, the Full way: the spells of the first levels that change a blow struck with a weapon.
// Divine Favor adds to it; Shillelagh and True Strike have it made with the caster's spellcasting ability.
//
// Pure rules, each held against the spell's sentence in the book by tests/unit/rulebook-held.test.ts.

import type { Attack, DamagePart } from "./rulebook-attack.ts";
import { isMark } from "./rulebook-held.ts";
import { modifierWith, weaponOf } from "./rulebook-mastery.ts";
import { ABILITY_NAME, abilityModifier, type Sheet } from "./rulebook-play.ts";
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

/** An attack as a spell has it made, and why. */
export interface Spelled {
  bonus: number;
  damage: DamagePart[];
  /** The modifier it is made with in place of the weapon's own, when a spell says so. */
  swung: number | null;
  /** Shillelagh is on the weapon it is made with. */
  shillelagh: boolean;
  why: string[];
}

/**
 * One attack as True Strike or Shillelagh has it made. True Strike: "The attack uses your spellcasting ability for the
 * attack and damage rolls instead of using Strength or Dexterity." Shillelagh: "you can use your spellcasting ability
 * instead of Strength", so the better of the two, "and the weapon's damage die becomes a d8".
 */
export function spelledAttack(sheet: Pick<Sheet, "scores" | "casting" | "character">, attack: Pick<Attack, "name" | "bonus" | "damage">, how: "melee" | "ranged", by: { trueStrike: boolean; cudgel: boolean }): Spelled {
  const casting = sheet.casting;
  const modifier = modifierWith(sheet as Sheet, attack);
  const spellMod = casting ? abilityModifier(sheet.scores[casting.ability]) : null;
  const shillelagh = spellMod !== null && by.cudgel && how === "melee" && isCudgel(attack);
  const swung = spellMod === null ? null : by.trueStrike ? spellMod : shillelagh && spellMod > modifier ? spellMod : null;
  const die = shillelagh ? shillelaghDie(casting!.level) : undefined;
  const made = swung !== null || die ? swungWith(attack, modifier, swung ?? modifier, die) : { bonus: attack.bonus, damage: attack.damage };
  const why: string[] = [];
  if (casting && swung !== null) why.push(`${by.trueStrike ? "True Strike" : "Shillelagh"}: made with their ${ABILITY_NAME[casting.ability]}, ${swung} in place of ${modifier}.`);
  if (die) why.push(`Shillelagh: the weapon's damage die is ${die.count}d${die.sides}.`);
  return { ...made, swung, shillelagh, why };
}

/**
 * What the ticks beside an attack need to know of the attacker as a caster, read from what the play screen is given:
 * the spell they hold and whether the app knows whom it is on, the cantrip True Strike, and Shillelagh on their weapon.
 */
export function casterScene(
  caster: (Pick<CastingView, "holding" | "on" | "cudgel" | "level" | "spells"> & Partial<Pick<CastingView, "slots">>) | undefined,
): { holding: string; markKnown: boolean; trueStrike: boolean; shillelagh: boolean; casterLevel?: number; pactSlot?: number } {
  if (!caster) return { holding: "", markKnown: false, trueStrike: false, shillelagh: false };
  // A Pact Magic slot that is left: what an Eldritch Smite is paid with.
  const pact = caster.slots?.find((x) => x.pact && x.left > 0)?.level;
  return {
    ...(pact !== undefined ? { pactSlot: pact } : {}),
    holding: caster.holding,
    markKnown: isMark(caster.holding) && (caster.on?.length ?? 0) > 0,
    trueStrike: caster.spells.some((s) => s.name === "True Strike"),
    shillelagh: caster.cudgel === true,
    casterLevel: caster.level,
  };
}
