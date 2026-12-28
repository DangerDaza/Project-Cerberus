// Playing by the rule book, the Full way: what a Barbarian's Brutal Strike does besides its damage.
//
// classes/barbarian/barbarian-class-features/level-9-brutal-strike: "If the chosen attack roll hits, the target takes
// an extra 1d10 damage of the same type dealt by the weapon or Unarmed Strike, and you can cause one Brutal Strike
// effect of your choice." Each effect is a tick beside the attack, under the Brutal Strike's own, and the app carries
// it out with the hit: who was pushed stands beside nobody, whose Speed was cut has less of it to move with, and what
// waits for a roll is there when the roll is made (docs/rulebook.md R96).
//
// Pure rules. attack.ts puts what they come to on the hit's line, and rulebook-lasting.ts reads it back.

import type { Given } from "./rulebook-lasting.ts";
import type { Apart } from "./rulebook-tell.ts";

export const BRUTAL = "brutal-strike";
export const FORCEFUL = "brutal-forceful";
export const HAMSTRING = "brutal-hamstring";
export const STAGGERING = "brutal-staggering";
export const SUNDERING = "brutal-sundering";
/** The move that can follow a Forceful Blow: a tick of its own, since it is theirs to make or not. */
export const FOLLOW = "brutal-follow";

export const BRUTAL_IDS = [FORCEFUL, HAMSTRING, STAGGERING, SUNDERING] as const;
export type BrutalId = (typeof BRUTAL_IDS)[number];
/** Whether a tick is one of a Brutal Strike's own: an effect, or the move after a Forceful Blow. */
export const isBrutalTick = (id: string): boolean => id === FOLLOW || (BRUTAL_IDS as readonly string[]).includes(id);

/** The levels that bring it, its two later effects, and a second effect with one blow. */
export const BRUTAL_LEVEL = 9;
export const IMPROVED_BRUTAL_LEVEL = 13;
export const SECOND_BRUTAL_LEVEL = 17;

/** How many d10 it adds: classes/barbarian/barbarian-class-features/level-17-improved-brutal-strike, "increases to 2d10". */
export const brutalDice = (level: number): number => (level >= SECOND_BRUTAL_LEVEL ? 2 : 1);
/** How many effects go with one: the same feature, "you can use two different Brutal Strike effects whenever you use your Brutal Strike feature". */
export const brutalMost = (level: number): number => (level >= SECOND_BRUTAL_LEVEL ? 2 : 1);

/** "The target is pushed 15 feet straight away from you." */
export const FORCEFUL_FEET = 15;
/** "The target's Speed is reduced by 15 feet until the start of your next turn." */
export const HAMSTRING_FEET = 15;
/** "the next attack roll made by another creature against the target gains a +5 bonus to the roll" */
export const SUNDERING_PLUS = 5;

export const FORCEFUL_NAME = "Forceful Blow";
export const HAMSTRING_NAME = "Hamstring Blow";
export const STAGGERING_NAME = "Staggering Blow";
export const SUNDERING_NAME = "Sundering Blow";
export const FOLLOW_NAME = "Follow the Forceful Blow";

/** Why the next saving throw of whoever was staggered is rolled twice for the lower die. */
export const STAGGERED_WHY = `${STAGGERING_NAME}: Disadvantage on their next saving throw.`;

/** The effects, in the book's order, with the level that brings each and what its tick says. */
export const BRUTAL_EFFECTS: readonly { id: BrutalId; name: string; from: number; says: string }[] = [
  { id: FORCEFUL, name: FORCEFUL_NAME, from: BRUTAL_LEVEL, says: `With a Brutal Strike that hits: the target is pushed ${FORCEFUL_FEET} feet straight back, away from everyone they stood beside.` },
  { id: HAMSTRING, name: HAMSTRING_NAME, from: BRUTAL_LEVEL, says: `With a Brutal Strike that hits: the target has ${HAMSTRING_FEET} feet less Speed until the Barbarian's next turn begins. Only the newest Hamstring Blow on someone counts.` },
  {
    id: STAGGERING,
    name: STAGGERING_NAME,
    from: IMPROVED_BRUTAL_LEVEL,
    says: "With a Brutal Strike that hits: the target has Disadvantage on the next saving throw it makes, and makes no Opportunity Attack until the Barbarian's next turn begins.",
  },
  {
    id: SUNDERING,
    name: SUNDERING_NAME,
    from: IMPROVED_BRUTAL_LEVEL,
    says: `With a Brutal Strike that hits: the next attack roll somebody else makes against the target gains +${SUNDERING_PLUS}, if it is made before the Barbarian's next turn begins.`,
  },
];
export const FOLLOW_SAYS = "After a Forceful Blow: they move up to half their Speed straight after the target, and nobody gets an Opportunity Attack for it.";

const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** What a Brutal Strike's ticks come to. */
export interface BrutalAsk {
  /** The effects that go with it, in the book's order. */
  effects: BrutalId[];
  /** The move after a Forceful Blow was asked for, and there is a Forceful Blow to follow. */
  follow: boolean;
  /** A line for each tick that was left out. */
  why: string[];
}

/**
 * The effects that go with one Brutal Strike, out of the ticks that came with it: one, or two different ones from
 * level 17, and none that their level has not brought. What is over that is left out with a line, and the blow is
 * still made.
 */
export function brutalAsk(level: number, ticked: readonly string[]): BrutalAsk {
  const most = brutalMost(level);
  const asked = BRUTAL_EFFECTS.filter((e) => level >= e.from && ticked.includes(e.id));
  const effects = asked.slice(0, most).map((e) => e.id);
  const why = asked.slice(most).map((e) => `${e.name} was left out: ${most === 1 ? "one effect goes" : "two different effects go"} with a Brutal Strike.`);
  const follow = ticked.includes(FOLLOW) && effects.includes(FORCEFUL);
  if (ticked.includes(FOLLOW) && !follow) why.push(`${FOLLOW_NAME} was left out: there is no Forceful Blow to follow.`);
  return { effects, follow, why };
}

/** The effects by name, for the reason beside the damage: "a Forceful Blow and a Sundering Blow". */
export const brutalNames = (effects: readonly BrutalId[]): string => listed(BRUTAL_EFFECTS.filter((e) => effects.includes(e.id)).map((e) => `a ${e.name}`));

/** Where and when the blow landed, as far as its effects care. */
export interface BrutalAt {
  /** A fight is on: what lasts is kept with the line. Outside one there are no turns for it to end with, and it is only told. */
  fighting: boolean;
  /** The attack was made hand to hand, so the two stood within reach of each other. */
  melee: boolean;
  /** The attacker's Speed as it is now. */
  speed: number;
  /** They follow a Forceful Blow. */
  follow: boolean;
  /** The Staggering Blow's Disadvantage was already on a saving throw the blow itself brought, and is used up. */
  staggered: boolean;
}

/** What the effects did, for the hit's line. */
export interface BrutalDone {
  gives: Given[];
  away: Apart[];
  /** A sentence for each effect, as the line tells it. */
  says: string[];
}

/**
 * Carries out the effects of a Brutal Strike that hit somebody who still stands.
 *
 * - Forceful Blow: "The target is pushed 15 feet straight away from you. You can then move up to half your Speed
 *   straight toward the target without provoking Opportunity Attacks." Pushed, they stand beside nobody. Whoever
 *   follows a blow made hand to hand with half their Speed of 15 feet or more stands beside them again, and beside
 *   nobody else; with less, or after a thrown weapon, they are on their way and beside nobody.
 * - Hamstring Blow: "The target's Speed is reduced by 15 feet until the start of your next turn. A target can be
 *   affected by only one Hamstring Blow at a time—the most recent one."
 * - Staggering Blow: "The target has Disadvantage on the next saving throw it makes, and it can't make Opportunity
 *   Attacks until the start of your next turn."
 * - Sundering Blow: "Before the start of your next turn, the next attack roll made by another creature against the
 *   target gains a +5 bonus to the roll."
 */
export function brutalDone(effects: readonly BrutalId[], by: { id: number; name: string }, target: { id: number; name: string }, at: BrutalAt): BrutalDone {
  const out: BrutalDone = { gives: [], away: [], says: [] };
  const base = { personId: target.id, who: target.name, by: by.id };
  const has = (id: BrutalId): boolean => effects.includes(id);
  if (has(FORCEFUL)) {
    out.away.push({ personId: target.id, feet: FORCEFUL_FEET });
    const half = Math.floor(Math.max(0, at.speed) / 2);
    let then = "";
    if (at.follow && half <= 0) then = ` ${by.name} cannot follow: their Speed is 0.`;
    else if (at.follow && at.melee && half >= FORCEFUL_FEET) {
      out.away.push({ personId: by.id, near: target.id });
      then = ` ${by.name} goes straight after them and stands beside them again, and nobody gets an Opportunity Attack for it.`;
    } else if (at.follow) {
      out.away.push({ personId: by.id, after: target.id, feet: half });
      then = ` ${by.name} goes up to ${half} feet straight after them, and nobody gets an Opportunity Attack for it.`;
    }
    out.says.push(`${FORCEFUL_NAME}: ${target.name} is driven ${FORCEFUL_FEET} feet back.${then}`);
  }
  if (has(HAMSTRING)) {
    if (at.fighting) out.gives.push({ ...base, what: "speed", source: HAMSTRING_NAME, until: "start", amount: -HAMSTRING_FEET, single: true });
    out.says.push(`${HAMSTRING_NAME}: ${target.name} has ${HAMSTRING_FEET} feet less Speed until ${by.name}'s next turn.`);
  }
  if (has(STAGGERING)) {
    if (at.fighting && !at.staggered) out.gives.push({ ...base, what: "staggered", source: STAGGERING_NAME, until: "fight" });
    if (at.fighting) out.gives.push({ ...base, what: "addled", source: STAGGERING_NAME, until: "start" });
    out.says.push(
      at.staggered
        ? `${STAGGERING_NAME}: ${target.name} makes no Opportunity Attack until ${by.name}'s next turn.`
        : `${STAGGERING_NAME}: ${target.name} has Disadvantage on their next saving throw, and makes no Opportunity Attack until ${by.name}'s next turn.`,
    );
  }
  if (has(SUNDERING)) {
    if (at.fighting) out.gives.push({ ...base, what: "sundered", source: SUNDERING_NAME, until: "start", amount: SUNDERING_PLUS });
    out.says.push(`${SUNDERING_NAME}: the next attack roll against ${target.name} by anyone but ${by.name} gains +${SUNDERING_PLUS}, before ${by.name}'s next turn.`);
  }
  return out;
}
