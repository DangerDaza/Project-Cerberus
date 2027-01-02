// Monsters that cling to whoever they hit, and the one that closes around them (docs/rulebook.md R222): the Stirge, the
// Darkmantle, the Cloaker and the Animated Rug of Smothering.
//
// What their attack says is read in rulebook-rider.ts. What it leaves lasts like everything else a fight leaves on
// somebody (rulebook-lasting.ts): "attached" on whoever they cling to, or a grip for the Rug, and with it whatever rides
// on that: Blinded, no breath, damage as a turn begins. `ties` on it says what the one that clings can still do.
//
// Pure. src/server/rulebook/clings.ts does what comes as turns begin and end.

import type { Given } from "./rulebook-lasting.ts";
import { fullWhy } from "./rulebook-swallow.ts";

/** What letting go costs something that clings: "can detach itself by spending 5 feet of its movement". */
export const DETACH_FEET = 5;
/** The levels of Exhaustion nobody lives through: "You die if your Exhaustion level is 6." */
export const EXHAUSTION_DIES = 6;

/** Whom somebody clings to. */
export const clingsTo = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "attached" && g.by === personId && !g.loose);
/** What clings to somebody, and goes where they go. */
export const clingersOf = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.what === "attached" && g.personId === personId && !g.loose);

/** What an attack of somebody's leaves them unable to do for as long as it lasts, or nothing. */
export const tieOf = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.ties !== undefined && g.by === personId && !g.loose);

/** Whether the app has somebody leave this one alone, since they go on at the one they cling to or have closed around. */
export const tiedElsewhere = (on: readonly Given[], personId: number, other: number): boolean => {
  const mine = on.filter((g) => g.ties !== undefined && g.by === personId && !g.loose);
  return mine.length > 0 && !mine.some((g) => g.personId === other);
};

/** The levels of Exhaustion somebody has for want of breath: "When a creature can breathe again, it removes all levels of Exhaustion it gained from suffocating." */
export const chokedLevels = (on: readonly Given[], personId: number): number => on.reduce((n, g) => n + (g.what === "choking" && g.personId === personId ? (g.amount ?? 0) : 0), 0);
/** And those a Troll has for its missing limbs: "The troll has 1 Exhaustion level for each missing limb" (docs/rulebook.md R250). */
export const limbsMissing = (on: readonly Given[], personId: number): number => on.reduce((n, g) => n + (g.what === "limbs" && g.personId === personId ? (g.amount ?? 1) : 0), 0);

/** And those that years weigh on somebody with, until a Long Rest (docs/rulebook.md R252). */
export const agedLevels = (on: readonly Given[], personId: number): number => on.reduce((n, g) => n + (g.what === "aged" && g.personId === personId ? (g.amount ?? 1) : 0), 0);

const held = (g: Given): string => (g.what === "attached" ? `clings to ${g.who}` : `is wrapped around ${g.who}`);

/**
 * Why somebody cannot make an attack at all while what it did lasts, or nothing: "While attached, the stirge can't make
 * Proboscis attacks", "While grappling the target, the rug can't take this action". It holds on with all of itself, so
 * there is no Unarmed Strike beside it either (a choice of the app's). And "it can't use Bite while it has a swallowed
 * target" (a Giant Toad; docs/rulebook.md R234).
 */
export function tiedUp(on: readonly Given[], personId: number, attack: string): string {
  const g = on.find((x) => x.ties === "self" && x.by === personId && !x.loose);
  return g && (attack === g.source || attack === "Unarmed Strike") ? `It ${held(g)}, and makes no ${attack} attack meanwhile. It has to let go first.` : fullWhy(on, personId, attack);
}

/** Why an attack cannot be aimed at this one, or nothing. */
export function tiedWhy(on: readonly Given[], me: { id: number; name: string }, target: { id: number; name: string }, attack: string): string {
  const g = on.find((x) => x.what === "attached" && x.by === me.id && !x.loose);
  if (g && g.personId !== target.id) {
    // "While attached to a target, the darkmantle can attack only the target".
    if (g.ties === "only") return `${me.name} ${held(g)}, and can attack nobody else. It has to let go first.`;
    // "the cloaker can't make Attach attacks against other targets".
    if (g.ties === "others" && attack === g.source) return `${me.name} ${held(g)}, and makes no ${attack} attack at anybody else. It has to let go first.`;
  }
  // "While Grappled, the target ... can't be targeted by the crocodile's Tail."
  const grip = on.find((x) => x.bars === attack && x.by === me.id && x.personId === target.id);
  return grip ? `${me.name} has hold of ${target.name}, and cannot aim ${attack} at them meanwhile.` : "";
}

/** Why something that clings does not walk off by itself. */
export const clingsWalk = (who: string, g: Given): string => `${who} ${held(g)} and goes where they go. It has to let go first, which takes ${DETACH_FEET} feet of its movement.`;

/** What is said as it takes hold, by what it does to them. */
export const clingSays = (who: string, target: string, does: { blinded: boolean; chokes: boolean }): string =>
  `${who} clings to ${target}${does.blinded && does.chokes ? ", who can neither see nor breathe under it" : does.blinded ? ", who cannot see meanwhile" : does.chokes ? ", who cannot breathe under it" : ""}.`;
/** The Rug's. */
export const smotherSays = (who: string, target: string, does: { blinded: boolean; chokes: boolean; restrained: boolean }): string =>
  `${who} closes around ${target} in place of the blow: ${target} cannot move away${does.blinded && does.chokes ? ", see or breathe" : does.blinded ? " or see" : does.chokes ? " or breathe" : ""}.`;

/** rules-glossary/rules-definitions/suffocation-hazard: "it gains 1 Exhaustion level at the end of each of its turns." */
export const chokesSays = (who: string, level: number, dies: boolean): string => (dies ? `${who} has been without breath too long.` : level === 1 ? `${who} cannot breathe, and begins to weaken.` : `${who} still cannot breathe, and grows weaker.`);

/** Whoever goes halves with what clings to them: what they take of the blow it took. */
export const halvesSays = (who: string, by: string): string => `${by} is so close around ${who} that they take half of it.`;
