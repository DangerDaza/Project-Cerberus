// Playing by the rule book, the Full way: what a class adds to an attack.
//
// Pure rules. Each is a tick on the Attack panel, offered only to someone
// whose class, level and choices give it, and only while what it needs is
// switched on (a Barbarian's Rage, a Paladin's Sacred Weapon). The app rolls
// the extra dice with the attack's own, so a Critical Hit doubles them as it
// doubles the weapon's ("roll the attack's damage dice twice",
// playing-the-game/damage-and-healing/critical-hits).

import type { DamagePart } from "./rulebook-attack.ts";
import { SUBCLASS_LEVEL, classKeyOf, rageDamage, sneakDice, type ClassState } from "./rulebook-classes.ts";
import type { DamageType } from "./rulebook-full.ts";
import { abilityModifier, signed } from "./rulebook-play.ts";

export const STRIKE_IDS = ["rage-damage", "frenzy", "sneak-attack", "cunning-strike", "colossus-slayer", "sacred-weapon"] as const;
export type StrikeId = (typeof STRIKE_IDS)[number];

export interface StrikeTick {
  id: StrikeId;
  name: string;
  /** What ticking it does, and when the book allows it. */
  says: string;
  /** Ticked when the panel opens. */
  start: boolean;
}

const has = (s: ClassState, pick: string, option: string): boolean => (s.picks?.[pick] ?? []).includes(option);

/** The ticks an attacker is offered, for an attack made hand to hand or from a distance. */
export function strikeTicks(s: ClassState | null, on: readonly string[], how: "melee" | "ranged"): StrikeTick[] {
  const key = classKeyOf(s?.cls);
  if (!s || !key) return [];
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const sub = s.sub && L >= SUBCLASS_LEVEL;
  const out: StrikeTick[] = [];
  if (key === "barbarian" && on.includes("rage")) {
    // classes/barbarian/barbarian-class-features/level-1-rage, "Rage Damage".
    out.push({ id: "rage-damage", name: "Made with Strength", says: `Rage Damage: ${rageDamage(L)} more on a hit with a weapon or an Unarmed Strike that uses Strength.`, start: how === "melee" });
    // classes/barbarian/barbarian-subclass-path-of-the-berserker/level-3-frenzy
    if (sub) out.push({ id: "frenzy", name: "Frenzy", says: `After a Reckless Attack, the first hit of their turn made with Strength deals ${rageDamage(L)}d6 more.`, start: false });
  }
  if (key === "rogue") {
    // classes/rogue/rogue-class-features/level-1-sneak-attack
    out.push({
      id: "sneak-attack",
      name: "Sneak Attack",
      says: `Once a turn, with a Finesse or a Ranged weapon: ${sneakDice(L)}d6 more when they have Advantage, or an ally who can act is within 5 feet of the target and they have no Disadvantage.`,
      start: false,
    });
    // classes/rogue/rogue-class-features/level-5-cunning-strike
    if (L >= 5) out.push({ id: "cunning-strike", name: "Cunning Strike", says: "Poison, Trip or Withdraw in place of one Sneak Attack die. Say which; a saving throw it asks for is rolled under the roll button.", start: false });
  }
  if (key === "ranger" && sub && has(s, "prey", "colossus-slayer")) {
    // classes/ranger/ranger-subclass-hunter/level-3-hunters-prey
    out.push({ id: "colossus-slayer", name: "Colossus Slayer", says: "Once a turn, a hit with a weapon deals 1d8 more to a creature that is missing any of its Hit Points.", start: false });
  }
  if (key === "paladin" && sub && on.includes("sacred-weapon")) {
    // classes/paladin/paladin-subclass-oath-of-devotion/level-3-sacred-weapon
    out.push({ id: "sacred-weapon", name: "With the Sacred Weapon", says: `${signed(Math.max(1, abilityModifier(s.scores.cha)))} on the attack roll, their Charisma modifier.`, start: true });
  }
  return out;
}

export interface Strike {
  /** Added to the d20. */
  toHit: number;
  /** More damage on a hit, of the attack's own type. */
  damage: DamagePart[];
  /** What was added to the attack roll, a line each. */
  hitWhy: string[];
  /** What was added to the damage, a line each. Said only when the attack hits. */
  damageWhy: string[];
}

/**
 * What the ticks come to for one attack. A tick the attacker is not offered
 * is left out without a word, so a request cannot give anyone what their
 * class does not.
 */
export function strikeOf(
  s: ClassState | null,
  on: readonly string[],
  ticked: readonly string[],
  ctx: { how: "melee" | "ranged"; kind: DamageType | ""; targetHurt: boolean },
): Strike {
  const out: Strike = { toHit: 0, damage: [], hitWhy: [], damageWhy: [] };
  if (!s) return out;
  const offered = strikeTicks(s, on, ctx.how).map((t) => t.id);
  const want = (id: StrikeId): boolean => offered.includes(id) && ticked.includes(id);
  const L = Math.min(20, Math.max(1, Math.trunc(s.level)));
  const dice = (count: number, sides: number): DamagePart => ({ count, sides, plus: 0, kind: ctx.kind });
  if (want("rage-damage")) {
    out.damage.push({ count: 0, sides: 0, plus: rageDamage(L), kind: ctx.kind });
    out.damageWhy.push(`Rage Damage: ${rageDamage(L)} more.`);
  }
  if (want("frenzy")) {
    out.damage.push(dice(rageDamage(L), 6));
    out.damageWhy.push(`Frenzy: ${rageDamage(L)}d6 more.`);
  }
  if (want("sneak-attack")) {
    const cunning = want("cunning-strike");
    const count = sneakDice(L) - (cunning ? 1 : 0);
    if (count > 0) out.damage.push(dice(count, 6));
    out.damageWhy.push(cunning ? `Sneak Attack: ${count}d6 more, one die given up for a Cunning Strike.` : `Sneak Attack: ${count}d6 more.`);
  }
  if (want("colossus-slayer")) {
    if (ctx.targetHurt) {
      out.damage.push(dice(1, 8));
      out.damageWhy.push("Colossus Slayer: 1d8 more.");
    } else {
      out.damageWhy.push("Colossus Slayer adds nothing: the target was missing none of its Hit Points.");
    }
  }
  if (want("sacred-weapon")) {
    out.toHit = Math.max(1, abilityModifier(s.scores.cha));
    out.hitWhy.push(`Sacred Weapon: ${signed(out.toHit)}.`);
  }
  return out;
}
