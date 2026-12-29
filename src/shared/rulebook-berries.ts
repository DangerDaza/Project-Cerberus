// Goodberry's berries, in a world played the Full way (docs/rulebook.md R145).
//
// spells/spell-descriptions/goodberry: "Ten berries appear in your hand and are infused with magic for the duration.
// A creature can take a Bonus Action to eat one berry. Eating a berry restores 1 Hit Point, and the berry provides
// enough nourishment to sustain a creature for one day." And: "Uneaten berries disappear when the spell ends."
//
// A casting's berries are kept on their caster as one thing that lasts (src/shared/rulebook-lasting.ts, "berries"):
// its count is what is left of the ten, and its Duration is the spell's 24 hours, so the story's clock and the rests
// end it as they end every other spell that lasts by the hour. Eating one is a line that writes the count anew, one
// lower, beside the Hit Point it restores (src/server/rulebook/berries.ts). Nothing else is stored.

import type { Given } from "./rulebook-lasting.ts";
import { hoursBetween } from "./time.ts";

/** The spell that makes them. */
export const BERRY_SPELL = "Goodberry";
/** "Eating a berry restores 1 Hit Point". */
export const BERRY_HEALS = 1;

/**
 * The berries somebody holds, a casting's at a time, the casting that ends first in front: the one cast earlier by
 * the story's clock, and where the clock cannot tell, the one written down earlier.
 */
export function berriesOf(on: readonly Given[], personId: number): Given[] {
  const mine = on.filter((g) => g.what === "berries" && g.personId === personId && (g.amount ?? 0) > 0);
  return mine
    .map((g, i) => ({ g, i }))
    .sort((a, b) => {
      const later = a.g.since && b.g.since ? hoursBetween(a.g.since, b.g.since) : null;
      return later === null || later === 0 ? a.i - b.i : later > 0 ? -1 : 1;
    })
    .map((x) => x.g);
}

/** How many berries somebody holds, of every casting together. */
export const berriesHeld = (on: readonly Given[], personId: number): number => berriesOf(on, personId).reduce((n, g) => n + (g.amount ?? 0), 0);

/** Everyone who holds a berry, by person id, in the order they are first met. */
export const berryHolders = (on: readonly Given[]): number[] => [...new Set(on.filter((g) => g.what === "berries" && (g.amount ?? 0) > 0).map((g) => g.personId))];

/**
 * Whose berry somebody eats when nobody is named: their own first, and then that of the first holder they may take
 * one from. `may` says whether a holder hands them one: in a fight only somebody on their own side does.
 */
export function berryFrom(on: readonly Given[], eaterId: number, may: (holderId: number) => boolean): number | null {
  const holders = berryHolders(on).filter((id) => id === eaterId || may(id));
  return holders.includes(eaterId) ? eaterId : (holders[0] ?? null);
}

/**
 * Whether a holder hands somebody a berry: they are here, and with a fight on the two are not on different sides of
 * it. Whoever is in no fight has no side to be on.
 */
export function berryMay(here: readonly number[], fighters: readonly { personId: number; side: string }[] | undefined, eaterId: number): (holderId: number) => boolean {
  const side = (id: number): string | undefined => fighters?.find((f) => f.personId === id)?.side;
  return (holderId) => here.includes(holderId) && (side(holderId) === undefined || side(eaterId) === undefined || side(holderId) === side(eaterId));
}

/** What the count is written as once one is eaten: the same casting's berries, one fewer. With none left it ends there. */
export const berryEaten = (batch: Given): Given => ({ ...batch, amount: Math.max(0, (batch.amount ?? 0) - 1), passed: true });

const many = (n: number): string => `${n} ${n === 1 ? "berry" : "berries"}`;

/** The line's first words. */
export const berryEats = (who: string, holder: string): string => (who === holder ? `${who} eats one of the berries of ${BERRY_SPELL}.` : `${who} eats one of ${holder}'s berries of ${BERRY_SPELL}.`);
/** What is left with whoever held it. */
export const berryLeft = (holder: string, left: number): string => (left > 0 ? `${holder} has ${many(left)} left.` : `${holder} has none left.`);
/** The short line of it, after the eater's name: what was eaten and what it restored. */
export const berryShort = (healed: number): string => (healed > 0 ? `eats a berry and is healed by ${healed}` : "eats a berry, and it restores nothing");
/** Already at their Hit Point maximum, a berry restores nothing. */
export const berryWhole = (who: string): string => `${who} is unhurt already, and it restores nothing.`;

/** For the narrator, beside what somebody carries, when a move is told in a fight. */
export const berriesCarried = (n: number): string => `${many(n)} a spell made`;

/** Nobody here holds one they could have. */
export const berryNone = (who: string): string => `There is no berry of ${BERRY_SPELL} here for ${who} to eat.`;
/** The one named holds none. */
export const berryNotTheirs = (holder: string): string => `${holder} holds no berry of ${BERRY_SPELL}.`;
/** In a fight nobody hands a berry to the other side. */
export const berryOtherSide = (who: string, holder: string): string => `${holder} is on the other side of this fight, and hands ${who} no berry.`;
/** "A creature can take a Bonus Action to eat one berry": whoever is down takes none. */
export const berryDown = (who: string, dead: boolean): string => (dead ? `${who} is dead.` : `${who} is down. Eating a berry takes a Bonus Action of their own, and they can take none.`);

/** What the Hit Points form says before it is pressed. */
export const berryAbout = (who: string, holder: string, held: number, fighting: boolean): string =>
  `${who} eats one of ${who === holder ? "their" : `${holder}'s`} ${many(held)} of ${BERRY_SPELL} and regains ${BERRY_HEALS} Hit Point${fighting ? ". It takes their Bonus Action" : ""}.`;
/** The button's title in a fight. */
export const BERRY_DOES = `A berry of ${BERRY_SPELL}: their Bonus Action, and ${BERRY_HEALS} Hit Point restored.`;
