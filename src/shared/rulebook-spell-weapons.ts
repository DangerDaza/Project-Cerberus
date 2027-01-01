// Playing by the rule book, the Full way: the spells of the first levels that change a blow struck with a weapon.
// Divine Favor adds to it; Shillelagh and True Strike have it made with the caster's spellcasting ability; Magic
// Weapon makes one weapon a magic weapon with a bonus to its rolls.
//
// Pure rules, each held against the spell's sentence in the book by tests/unit/rulebook-held.test.ts.

import type { Attack, DamagePart } from "./rulebook-attack.ts";
import { isMark } from "./rulebook-held.ts";
import type { Given } from "./rulebook-lasting.ts";
import { modifierWith, weaponOf } from "./rulebook-mastery.ts";
import { ABILITY_NAME, abilityModifier, type Sheet } from "./rulebook-play.ts";
import type { CastingView } from "./rulebook-spells.ts";
import { abilityFor } from "./rulebook-spells.ts";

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

// ---- Magic Weapon (spells/spell-descriptions/magic-weapon) -----------------------------

export const MAGIC_WEAPON = "Magic Weapon";
export const isMagicWeapon = (spell: string): boolean => spell === MAGIC_WEAPON;

/**
 * "Until the spell ends, that weapon becomes a magic weapon with a +1 bonus to attack rolls and damage rolls." And
 * with a bigger spell slot: "The bonus increases to +2 with a level 3–5 spell slot. The bonus increases to +3
 * with a level 6+ spell slot."
 */
export const magicWeaponBonus = (slot: number): number => (slot >= 6 ? 3 : slot >= 3 ? 2 : 1);

/**
 * "You touch a nonmagical weapon." A sheet does not say what a weapon is made of: the app's one sign of a magic
 * weapon is a bonus written in its name, the way the book names them ("Longsword +1").
 */
export const isMagic = (attack: Pick<Attack, "name">): boolean => /\+\s*\d/.test(attack.name);

/** The nonmagical weapons among somebody's attacks, by the book's names: each once, in the sheet's order. */
export function plainWeapons(attacks: readonly Pick<Attack, "name">[]): string[] {
  const out: string[] = [];
  for (const a of attacks) {
    const weapon = weaponOf(a)?.name;
    if (weapon && !isMagic(a) && !out.includes(weapon)) out.push(weapon);
  }
  return out;
}

/** What the form offers in place of a weapon's name: whoever has one nonmagical weapon needs none said. */
export const ONLY_WEAPON = "Their only weapon";

/**
 * Which weapon of theirs Magic Weapon is on: the one asked for, or the only nonmagical one they have. A fist, a
 * bite and a claw are no weapons, and a weapon that is magic already is not for it: "You touch a nonmagical weapon."
 */
export function weaponFor(who: string, attacks: readonly Pick<Attack, "name">[], asked: string): { weapon: string } | { problem: string } {
  const plain = plainWeapons(attacks);
  const none = `${who} has no nonmagical weapon for Magic Weapon to be on.`;
  const want = asked.trim().toLowerCase();
  if (want) {
    const found = plain.find((w) => w.toLowerCase() === want);
    if (found) return { weapon: found };
    const magic = attacks.find((a) => isMagic(a) && weaponOf(a)?.name.toLowerCase() === want);
    if (magic) return { problem: `${who}'s ${magic.name} is a magic weapon already, and Magic Weapon is for a nonmagical weapon.` };
    return { problem: plain.length > 0 ? `${who} has no ${asked.trim()}. Magic Weapon is for one of theirs: ${plain.join(", ")}.` : none };
  }
  if (plain.length === 1) return { weapon: plain[0]! };
  return { problem: plain.length === 0 ? none : `Say which weapon of ${who}'s Magic Weapon is on: ${plain.join(", ")}.` };
}

/**
 * The Magic Weapon on the weapon this attack of theirs is made with, if there is one. Cast on the same weapon by
 * two casters, the two do not add up: "the most potent effect—such as the highest bonus—from those castings applies"
 * (spells/casting-spells/effects/combining-spell-effects).
 */
export function honedOn(lasting: readonly Given[], personId: number, attack: Pick<Attack, "name">): number {
  if (isMagic(attack)) return 0;
  const weapon = weaponOf(attack)?.name;
  if (weapon === undefined) return 0;
  return Math.max(0, ...lasting.filter((g) => g.what === "honed" && g.personId === personId && g.word === weapon).map((g) => g.amount ?? 1));
}

/** An attack with a Magic Weapon's bonus on its attack roll and on the weapon's own damage roll. */
export function honedAttack(attack: Pick<Attack, "bonus" | "damage">, by: number): { bonus: number; damage: DamagePart[] } {
  return { bonus: attack.bonus + by, damage: attack.damage.map((d, i) => (i === 0 ? { ...d, plus: d.plus + by } : d)) };
}
export const honedWhy = (by: number, source = "Magic Weapon"): string => `${source}: +${by} to the attack roll and the damage roll.`;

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
export function spelledAttack(sheet: Pick<Sheet, "scores" | "casting" | "character">, attack: Pick<Attack, "name" | "bonus" | "damage">, how: "melee" | "ranged", by: { trueStrike: boolean; cudgel: boolean; honed?: number; honedBy?: string }): Spelled {
  const casting = sheet.casting;
  const modifier = modifierWith(sheet as Sheet, attack);
  const ability = abilityFor(sheet, by.trueStrike ? "true strike" : "shillelagh");
  const spellMod = ability ? abilityModifier(sheet.scores[ability]) : null;
  const shillelagh = spellMod !== null && by.cudgel && how === "melee" && isCudgel(attack);
  const swung = spellMod === null ? null : by.trueStrike ? spellMod : shillelagh && spellMod > modifier ? spellMod : null;
  const die = shillelagh ? shillelaghDie(casting!.level) : undefined;
  const own = swung !== null || die ? swungWith(attack, modifier, swung ?? modifier, die) : { bonus: attack.bonus, damage: attack.damage };
  // Magic Weapon on the weapon it is made with (`honed`, from `honedOn`): its bonus on both rolls.
  const honed = by.honed ?? 0;
  const made = honed > 0 ? honedAttack(own, honed) : own;
  const why: string[] = [];
  if (ability && swung !== null) why.push(`${by.trueStrike ? "True Strike" : "Shillelagh"}: made with their ${ABILITY_NAME[ability]}, ${swung} in place of ${modifier}.`);
  if (die) why.push(`Shillelagh: the weapon's damage die is ${die.count}d${die.sides}.`);
  if (honed > 0) why.push(honedWhy(honed, by.honedBy));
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
