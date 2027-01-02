// A fight under water (docs/rulebook.md R284): who swims, what water does to a weapon and to fire, and whose breath
// runs out. Where the water is over somebody's head is said by the map (rulebook-map.ts): a square of deep water on a
// ground with air over it, or a ground that is under water whole. Without a map nobody is under water.
//
// Pure rules, held against the book's sentences by tests/unit/rulebook-water.test.ts.

import type { Attack } from "./rulebook-attack.ts";
import { abilityModifier } from "./rulebook-play.ts";
import type { Given } from "./rulebook-lasting.ts";
import { allDeep, type Ground, type Stand, type Walker } from "./rulebook-map.ts";
import { weaponOf } from "./rulebook-mastery.ts";

/** How they are in the water: in it with air over them, or on a ground that is under water whole. */
export type Depth = "in" | "under";

export const depthOf = (ground: Ground, at: Stand): Depth | undefined => (!allDeep(ground, at, at.size) ? undefined : ground.deep ? "under" : "in");

/** Somebody's place as an attack is made from it: whether they are over the water on wings, and whether they swim. */
export type Swimmer = Stand & Pick<Walker, "dry" | "swims">;

/** Whether somebody is in the water there, and not over it. */
export const sunkAt = (ground: Ground, at: Swimmer): boolean => !at.dry && depthOf(ground, at) !== undefined;

/** An attack with what it is made with, where whoever asks has it. */
export type Armed = { span: string } & Partial<Pick<Attack, "name" | "damage">>;

const weaponIn = (attack: Armed): string | undefined => (attack.name === undefined ? undefined : weaponOf({ name: attack.name })?.name);

/**
 * Why a blow or a shot from there has Disadvantage for the water, or nothing.
 * playing-the-game/combat/underwater-combat/impeded-weapons: "When making a melee attack roll with a weapon underwater, a
 * creature that lacks a Swim Speed has Disadvantage on the attack roll unless the weapon deals Piercing damage." And of a
 * ranged one: "the attack roll has Disadvantage against a target within normal range." Claws, teeth, fists and spells are
 * no weapons.
 */
export function dragsWhy(ground: Ground, from: Swimmer, attack: Armed, how: "melee" | "ranged"): string {
  const weapon = weaponIn(attack);
  if (!weapon || !sunkAt(ground, from)) return "";
  if (how === "ranged") return `${weapon}: under water a shot or a throw has Disadvantage.`;
  return from.swims || attack.damage?.[0]?.kind === "Piercing" ? "" : `${weapon}: under water it has Disadvantage, with no Swim Speed and no Piercing damage.`;
}

/**
 * Why a shot gets nowhere under water, or nothing: "A ranged attack roll with a weapon underwater automatically misses a
 * target beyond the weapon's normal range". Nobody is asked to spend it.
 */
export function shortWhy(ground: Ground, from: Swimmer, attack: Armed, normal: number, feet: number, target: string): string {
  const weapon = weaponIn(attack);
  return weapon && feet > normal && sunkAt(ground, from) ? `${target} is ${feet} feet away, and under water a ${weapon} misses everybody more than ${normal} feet away.` : "";
}

// ---- breath -----------------------------------------------------------------------------------------

/** What the lines name it by. */
export const AIRLESS = "No air";

const ROUNDS_A_MINUTE = 10;
const LEAST_ROUNDS = 5;

/**
 * For how many rounds somebody holds their breath. rules-glossary/rules-definitions/suffocation-hazard: "A creature can
 * hold its breath for a number of minutes equal to 1 plus its Constitution modifier (minimum of 30 seconds) before
 * suffocation begins."
 */
export const breathRounds = (con: number): number => Math.max(LEAST_ROUNDS, (1 + abilityModifier(con)) * ROUNDS_A_MINUTE);

/** Who breathes what. `gills`: only water. `holds`: for so long that no fight outlasts it. */
export interface Lungs {
  water: boolean;
  gills: boolean;
  holds: boolean;
}

/**
 * Whether the air, or the water, is kept from somebody where they are. In deep water with air over it whoever breathes air
 * comes up for it as often as they like; "The shark can breathe only underwater."
 */
export const lacksAir = (lungs: Lungs, depth: Depth | undefined): boolean => !lungs.holds && (lungs.gills ? depth === undefined : depth === "under" && !lungs.water);

/** Somebody's breath as it is held from this round on: `amount` is the last round it lasts. */
export const breathGiven = (who: { id: number; name: string }, round: number, con: number): Given => ({ what: "breath", personId: who.id, who: who.name, by: who.id, source: AIRLESS, until: "fight", amount: round + breathRounds(con) - 1 });

const lasts = (rounds: number): string => (rounds < ROUNDS_A_MINUTE ? "half a minute" : rounds < 2 * ROUNDS_A_MINUTE ? "a minute" : `${Math.floor(rounds / ROUNDS_A_MINUTE)} minutes`);
export const holdsSays = (who: string, con: number, gills: boolean): string => `${who} ${gills ? "is out of the water and holds its breath" : "holds their breath"}: it lasts ${lasts(breathRounds(con))}.`;
export const outOfBreath = (who: string): string => `${who} has no breath left.`;
export const breathesSays = (who: string): string => `${who} can breathe again.`;
export const quenchedSays = (who: string): string => `The water puts out the fire on ${who}.`;
