// Heat Metal (spells/spell-descriptions/heat-metal), which is nothing like the other spells that hurt: it is on a thing
// and not on a creature, whoever touches the thing is hurt with no roll to avoid it, and the saving throw is about
// letting go (docs/rulebook.md R167).
//
// Pure rules, held against the spell's sentences in the book by tests/unit/rulebook-heat-metal.test.ts.

import { armorNamed, type Worn } from "./rulebook-armor.ts";
import type { Attack } from "./rulebook-attack.ts";
import type { Given } from "./rulebook-lasting.ts";
import { WEAPONS, weaponOf } from "./rulebook-mastery.ts";
import type { SpellEffect } from "./rulebook-spells.ts";

export const HEAT_METAL = "Heat Metal";
export const isHeatMetal = (spell: string): boolean => spell === HEAT_METAL;

/**
 * "Any creature in physical contact with the object takes 2d8 Fire damage when you cast the spell", and "The damage
 * increases by 1d8 for each spell slot level above 2." Its saving throw lessens none of it.
 */
export const HEAT_EFFECT: SpellEffect = {
  attack: null,
  save: "con",
  half: false,
  when: "cast",
  damage: [{ count: 2, sides: 8, plus: 0, kind: "Fire", mod: false }],
  heal: null,
  perSlot: { count: 1, sides: 8, plus: 0, kind: "", all: false },
  cantrip: null,
};

/**
 * The weapons of the book's table with no metal in them to speak of. The book names no weapon's material, so this list
 * is the app's own; every other weapon of the table has a head, a blade or a barrel of metal.
 */
export const NO_METAL: readonly string[] = ["Club", "Greatclub", "Quarterstaff", "Sling", "Whip", "Blowgun", "Shortbow", "Longbow", "Light Crossbow", "Hand Crossbow", "Heavy Crossbow"];

/** What of somebody's the spell can be on: "such as a metal weapon or a suit of Heavy or Medium metal armor". Hide is Medium armor and no metal. */
export function metalOf(sheet: { attacks?: readonly Pick<Attack, "name">[]; worn?: Worn }): string[] {
  const out: string[] = [];
  for (const a of sheet.attacks ?? []) {
    const weapon = weaponOf(a)?.name;
    if (weapon && !NO_METAL.includes(weapon) && !out.includes(weapon)) out.push(weapon);
  }
  const suit = armorNamed(sheet.worn?.armor ?? "");
  if (suit && suit.kind !== "light" && suit.name !== "Hide Armor") out.push(suit.name);
  return out;
}

/** Whether what the spell is on is held in a hand, and so can be let go of. Armor takes minutes to take off. */
export const canDrop = (object: string): boolean => WEAPONS.some((w) => w.name === object);

/** What the form offers in place of a name: whoever has one thing of metal needs none said. */
export const ONLY_METAL = "Their only metal thing";

/** Which thing of theirs glows: the one asked for, or the only one they have. */
export function metalFor(who: string, sheet: Parameters<typeof metalOf>[0], asked: string): { object: string } | { problem: string } {
  const has = metalOf(sheet);
  const want = asked.trim().toLowerCase();
  if (has.length === 0) return { problem: `${who} holds no metal weapon and wears no Medium or Heavy metal armor on their sheet, so ${HEAT_METAL} has nothing of theirs to heat.` };
  if (want) {
    const found = has.find((x) => x.toLowerCase() === want);
    return found ? { object: found } : { problem: `${who} has no ${asked.trim()} of metal. ${HEAT_METAL} can be on their ${has.join(", ")}.` };
  }
  return has.length === 1 ? { object: has[0]! } : { problem: `Say which thing of ${who}'s glows: ${has.join(", ")}.` };
}

/** The red-hot thing somebody's casting is on now, whoever has it or let go of it. */
export const heatedBy = (on: readonly Given[], caster: number): Given | undefined => on.find((g) => g.what === "heated" && g.by === caster);
/** It lies on the ground: nobody touches it, and nobody is hurt by it. */
export const letGoOf = (g: Given): boolean => (g.amount ?? 0) <= 0;

/** The heated weapon this attack is made with, when it lies on the ground: to strike with it is to pick it up again. */
export const droppedFor = (on: readonly Given[], personId: number, attack: Pick<Attack, "name">): Given | undefined => {
  const weapon = weaponOf(attack)?.name;
  return weapon === undefined ? undefined : on.find((g) => g.what === "heated" && g.personId === personId && g.word === weapon && letGoOf(g));
};
export const droppedWhy = (who: string, object: string): string => `${who} let go of their red-hot ${object}, and it lies on the ground. On their own turn they can pick it up again to strike with it.`;
export const pickedUpWhy = (who: string, object: string): string => `${who} picks up the red-hot ${object} again.`;

export const HEAT_KEEPS =
  "The app deals the damage at once, and again for a Bonus Action on each of the caster's later turns while the spell is held. Whoever is hurt and fails the saving throw drops a weapon; whoever keeps the thing, or wears it, has Disadvantage on attack rolls and ability checks until the caster's next turn begins. A weapon that was dropped hurts nobody until it is picked up to strike with.";
/** What became of the thing, for the line. */
export const heatedSays = (who: string, object: string, dropped: boolean): string => (dropped ? `${who} drops the red-hot ${object}.` : `${who} keeps the red-hot ${object}${canDrop(object) ? "" : " on"}, and has Disadvantage on attack rolls and ability checks for now.`);
