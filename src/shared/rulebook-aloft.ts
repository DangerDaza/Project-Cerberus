// Being up in the air, for every spell that takes somebody there (docs/rulebook.md R159).
//
// How high somebody is, is one thing given to them ("aloft", in feet), whatever took them up: wings of their own and Fly,
// with which they rise and come down on their own feet of movement, and Levitate, whose caster has them float. What it
// means for a blow, a step on the ground and a fall is said here once.

import { SQUARE_FEET } from "./rulebook-map.ts";
import type { FlySpeed } from "./rulebook-full.ts";
import type { Given } from "./rulebook-lasting.ts";
import { spillOf } from "./rulebook-spills.ts";

export const FLY = "Fly";
export const LEVITATE = "Levitate";
/** spells/spell-descriptions/fly: "the target gains a Fly Speed of 60 feet and can hover." */
export const FLY_FEET = 60;
/** spells/spell-descriptions/levitate: "rises vertically up to 20 feet". */
export const LIFT_FEET = 20;
/** The highest the app counts: a minute's flight. */
export const HIGHEST = 600;

/** How many feet somebody is above the ground. */
export const heightOf = (on: readonly Given[], personId: number): number => Math.max(0, ...on.filter((g) => g.what === "aloft" && g.personId === personId).map((g) => g.amount ?? 0));

/** How many feet higher one of two is than the other. */
export const gapOf = (on: readonly Given[], a: number, b: number): number => Math.abs(heightOf(on, a) - heightOf(on, b));

/** Why a blow by hand does not get there, or nothing. A blow of 5 feet strikes somebody 5 feet up, and nobody higher. */
export const tooHigh = (on: readonly Given[], by: number, target: { id: number; name: string }, reach: number): string => {
  const gap = gapOf(on, by, target.id);
  if (gap <= reach) return "";
  return `${target.name} is ${gap} feet ${heightOf(on, target.id) > heightOf(on, by) ? "up in the air" : "below"}, and this strikes ${reach} feet far.`;
};

/**
 * Areas that lie on the ground and do nothing to whoever is so many feet above it. A Flaming Sphere is 5 feet high, and
 * burns "within 5 feet of the sphere".
 */
const ON_GROUND: Readonly<Record<string, number>> = { Grease: SQUARE_FEET, Entangle: SQUARE_FEET, "Spike Growth": SQUARE_FEET, "Black Tentacles": SQUARE_FEET, "Flaming Sphere": 2 * SQUARE_FEET };
export const passesOver = (on: readonly Given[], source: string, personId: number): boolean => heightOf(on, personId) >= (ON_GROUND[source] ?? (spillOf(source) ? SQUARE_FEET : Infinity));

/** What a spell has somebody fly with, when one does. */
export const wingsOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "flies" && g.personId === personId);

/** What has them up in the air, for whoever went there on wings of their own (docs/rulebook.md R236). */
export const WINGS = "Wings";
/** The feet a Sorcerer's wings have: "For the duration, you have a Fly Speed of 60 feet." */
export const DRAGON_WINGS_FEET = 60;

/**
 * The best of what somebody can fly with now, or nothing (docs/rulebook.md R236). `own`: what their sheet has, or the
 * form they are in. `states`: what is switched on for them, a Dragonborn's wings and a Sorcerer's among it. `speed`:
 * their Speed as their sheet has it, and `more` what is on top of it or off it for now: "If an effect increases or
 * decreases your Speed for a time, any special speed you have increases or decreases by an equal amount for the same
 * duration." Their own wings come before a spell's that go no farther.
 */
export function flightOf(on: readonly Given[], personId: number, own: FlySpeed | undefined, states: readonly string[], speed: number, more: number): FlySpeed | undefined {
  const spell = wingsOf(on, personId);
  const all: FlySpeed[] = [
    ...(own && own.feet > 0 ? [own] : []),
    ...(states.includes("dragon-wings") ? [{ feet: DRAGON_WINGS_FEET }] : []),
    // character-origins/character-species/species-descriptions/dragonborn: "you have a Fly Speed equal to your Speed."
    ...(states.includes("draconic-flight") ? [{ feet: speed }] : []),
    ...(spell ? [{ feet: spell.amount ?? 0, hover: true as const, spell: true as const }] : []),
  ];
  const best = all.reduce<FlySpeed | undefined>((b, f) => (!b || f.feet > b.feet ? f : b), undefined);
  // Fly has its target hover whatever else they fly with.
  return best && { ...best, ...(all.some((f) => f.hover) ? { hover: true as const } : {}), feet: Math.max(0, best.feet + more) };
}

/** What somebody goes by, and what they have on their feet: whichever takes them farther (docs/rulebook.md R159, R236). */
export const goesBy = (walks: number, flight: FlySpeed | undefined): { speed: number; afoot: number; wings: boolean } => {
  const afoot = Math.max(0, walks);
  const wings = flight !== undefined && flight.feet > 0 && flight.feet >= afoot;
  return { speed: wings ? flight.feet : afoot, afoot, wings };
};
/** Whom somebody's Levitate has up. */
export const liftedBy = (on: readonly Given[], caster: number): Given | undefined => on.find((g) => g.what === "aloft" && g.by === caster && g.source === LEVITATE);

/** What its line calls itself among the things done. */
export const HEIGHT_ID = "height";

/** Whether somebody moved what they levitate since the turn that is on began: "by up to 20 feet in either direction on your turn". */
export function liftedAlready(lines: readonly ({ fight?: { type: string; next?: string }; use?: { action: string; personId: number } } | null | undefined)[], caster: number): boolean {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l?.fight && l.fight.type !== "join" && (l.fight.type !== "leave" || l.fight.next)) return false;
    if (l?.use?.action === HEIGHT_ID && l.use.personId === caster) return true;
  }
  return false;
}

export const heightSays = (who: string, was: number, now: number): string => (now === 0 ? `${who} comes down to the ground.` : `${who} ${now > was ? "rises" : "sinks"} to ${now} feet above the ground.`);
export const liftSays = (caster: string, who: string, was: number, now: number): string => (caster === who ? heightSays(who, was, now) : now === 0 ? `${caster} lets ${who} down to the ground.` : `${caster} has ${who} ${now > was ? "rise" : "sink"} to ${now} feet above the ground.`);

/** rules-glossary/rules-definitions/falling: "1d6 Bludgeoning damage at the end of the fall for every 10 feet it fell, to a maximum of 20d6". */
export const fallDice = (feet: number): number => Math.min(20, Math.floor(feet / 10));
export const fallSays = (who: string, feet: number): string => `${who} falls ${feet} feet.`;
/** What the check of whoever falls into deep water is against. */
export const DIVE_DC = 15;
export const splashSays = (who: string, feet: number, dive?: { roll: string; success: boolean }): string =>
  `${who} falls ${feet} feet into the water.${dive ? ` ${dive.roll} ${dive.success ? "They go in clean, for half the damage." : "They hit it flat."}` : ""}`;
/** rules-glossary/rules-definitions/flying: why whoever is up on wings of their own falls now. Nothing while they stay up. */
export const fallsNow = (flight: FlySpeed | undefined, now: { dead: boolean; prone: boolean; helpless: boolean }): boolean =>
  now.dead || !flight || (!flight.hover && (now.prone || now.helpless || flight.feet <= 0));

export const FLY_KEEPS = "They have a Fly Speed of 60 feet for 10 minutes, while Fly is held. In a fight they rise and come down with their feet of movement. In the air no blow by hand from the ground gets to them. If Fly ends while they are up they fall: 1d6 for every 10 feet.";
export const LEVITATE_KEEPS = "They float 20 feet up for 10 minutes, while Levitate is held, and cannot move from there. No blow by hand from the ground gets to them, and theirs get to nobody on it. Its caster can have them up to 20 feet higher or lower on each turn of their own. Somebody of the caster's own side goes up without a saving throw. When it ends they come down gently.";
