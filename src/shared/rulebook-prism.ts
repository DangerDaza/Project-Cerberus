// The rays of a Prismatic Spray (docs/rulebook.md R157).
//
// spells/spell-descriptions/prismatic-spray: "For each target, roll 1d8 to determine which color ray affects it,
// consulting the Prismatic Rays table." Five of them are damage, one turns to stone and one sends away. The damage of a
// colour is rolled once for everybody it strikes, as the damage of a spell for several is.

import type { Leaves } from "./rulebook-leaves.ts";
import type { DamagePart } from "./rulebook-attack.ts";
import type { SpellEffect } from "./rulebook-spells.ts";
import type { DamageType } from "./rulebook-full.ts";

export const PRISM = "Prismatic Spray";

/** "Each creature in the Cone makes a Dexterity saving throw." What each takes hangs on its own ray, so no damage is named here. */
export const PRISM_EFFECT: SpellEffect = { attack: null, save: "dex", half: true, when: "cast", damage: [], heal: null, perSlot: null, cantrip: null };

export interface Ray {
  color: string;
  /** "Failed Save: 12d6 Fire damage. Successful Save: Half as much damage." */
  kind?: DamageType;
  /** What a failed saving throw leaves, for the two that deal no damage. */
  leaves?: readonly Leaves[];
}

/** By what the d8 shows, from 1 to 7. An 8 is two of them: "Roll twice, rerolling any 8." */
export const RAYS: readonly Ray[] = [
  { color: "red", kind: "Fire" },
  { color: "orange", kind: "Acid" },
  { color: "yellow", kind: "Lightning" },
  { color: "green", kind: "Poison" },
  { color: "blue", kind: "Cold" },
  // "Failed Save: The target has the Restrained condition and makes a Constitution saving throw at the end of each of
  // its turns. If it successfully saves three times, the condition ends. If it fails three times, it has the Petrified
  // condition until it is freed by an effect like the Greater Restoration spell."
  { color: "indigo", leaves: [{ what: "restrained", until: "fight", again: "con", thrice: true, then: [{ what: "petrified", until: "fight" }] }] },
  // "Failed Save: The target has the Blinded condition and makes a Wisdom saving throw at the start of your next turn.
  // On a successful save, the condition ends. On a failed save, the condition ends, and the creature teleports to another
  // plane of existence (GM's choice)."
  { color: "violet", leaves: [{ what: "blinded", until: "fight", banishes: "wis" }] },
];

/** What a ray that deals damage deals. */
export const rayDice = (kind: DamageType): DamagePart => ({ count: 12, sides: 6, plus: 0, kind });

/** The rays the dice give one target: one, or two for an 8. */
export function raysFor(d8: () => number): { rolled: number[]; rays: Ray[] } {
  const first = d8();
  if (first !== 8) return { rolled: [first], rays: [RAYS[first - 1]!] };
  const again = (): number => {
    // The bound is for a die that shows nothing but 8.
    for (let n = 0; n < 40; n++) {
      const x = d8();
      if (x !== 8) return x;
    }
    return 1;
  };
  const two = [again(), again()];
  return { rolled: [8, ...two], rays: two.map((x) => RAYS[x - 1]!) };
}

/** What the line says of it: "The red ray strikes Walter." */
export const raysSay = (who: string, rays: readonly Ray[]): string => (rays.length > 1 ? `Two rays strike ${who}, ${rays[0]!.color} and ${rays[1]!.color}.` : `The ${rays[0]!.color} ray strikes ${who}.`);
export const raysWhy = (who: string, d8s: readonly number[], rays: readonly Ray[]): string => `${who}, 1d8: ${d8s.join(", then ")}. ${rays.map((x) => `${x.color[0]!.toUpperCase()}${x.color.slice(1)}`).join(" and ")}.`;

export const PRISM_KEEPS =
  "The app rolls 1d8 for each of those in the Cone, for the color of the ray that strikes them; an 8 is two rays. Red, orange, yellow, green and blue deal 12d6 damage, half on a success. On a failed saving throw indigo leaves them Restrained, with a Constitution saving throw as each of their turns ends: three that succeed end it, three that fail turn them to stone. Violet leaves them Blinded until their Wisdom saving throw as the caster's next turn begins, and one that fails sends them to another plane, out of the fight.";
