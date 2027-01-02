// Revivify, done by the app (docs/rulebook.md R140).
//
// spells/spell-descriptions/revivify: "You touch a creature that has died within the last minute. That creature
// revives with 1 Hit Point."
//
// playing-the-game/combat/the-order-of-combat: "A round represents about 6 seconds in the game world." So in a fight
// the last minute is the last ten rounds. Outside a fight the story has no clock finer than its scenes: whoever died
// in the scene that is on, with no rest since, died within the last minute.

import { applyEvent, freshStanding, type BookEvent } from "./rulebook-full.ts";
import { noBody, type Gone } from "./rulebook-remains.ts";
import { applyFight, type FightEvent, type FightState } from "./rulebook-fight.ts";

export const REVIVIFY = "Revivify";

export const isRevivify = (spell: string): boolean => spell.trim().toLowerCase() === "revivify";

/** Rounds in a minute: ten of about six seconds. */
export const ROUNDS_A_MINUTE = 10;

/** What the Cast form says the app does with it, before it is cast. */
export const REVIVE_KEEPS =
  "The app brings whoever it is cast on back to life with 1 Hit Point. It is for somebody who died within the last minute: in this scene, with no rest since, and in a fight no more than ten rounds ago. It uses up a diamond worth 300 GP, which the app takes from what its caster carries, once their belongings are written down.";

/** A dice line of the story as far as this reads it, in the order the story holds them. */
export interface DeathLine {
  book?: BookEvent;
  cast?: { results: readonly { book?: BookEvent }[] };
  rest?: { results?: readonly { book?: BookEvent }[] };
  use?: { results?: readonly { book?: BookEvent }[] };
  fight?: FightEvent;
}

/** How long ago somebody died, as far as the story's lines tell it. */
export interface DeathAge {
  /** A new scene has begun since. */
  scene: boolean;
  /** A rest has been taken since. */
  rested: boolean;
  /** Nothing is left of the body (rulebook-remains.ts). */
  gone?: Gone;
  /** Rounds of a fight that have gone by since: the times the turn they died on has come round again. 0 outside a fight. */
  rounds: number;
}

/** Every change to Hit Points inside one line, in the order the story reads them (bookEvents in src/server/rulebook/full.ts). */
function eventsIn(l: DeathLine): BookEvent[] {
  const out: BookEvent[] = [];
  if (l.book) out.push(l.book);
  for (const r of l.cast?.results ?? []) if (r.book) out.push(r.book);
  for (const r of l.rest?.results ?? []) if (r.book) out.push(r.book);
  for (const r of l.use?.results ?? []) if (r.book) out.push(r.book);
  return out;
}

/** What is kept while the lines are read: the rounds of fights that are over, and where the count of the one that is on stands. */
interface Counting extends DeathAge {
  /** Rounds counted in fights that are over, and before whoever had the turn left the fight. */
  before: number;
  /** Whose turn it was when they died, while that fighter is in the fight that is on. */
  on: number | null;
  /** How often that turn has begun again or been passed over since. */
  came: number;
  /** The round they died in, or the round that turn last came in. */
  last: number;
}

/**
 * How long ago somebody died, or null when they are not dead. `lines` are every dice line of the story, oldest first,
 * with "scene" where a scene began.
 *
 * In a fight a round has gone by each time the turn they died on begins again or is passed over. When whoever had
 * that turn is out of the fight, or the fight began after the death, the round's number counts, less the one that
 * may not be over: nobody is refused a moment too soon.
 */
export function deathAge(lines: readonly (DeathLine | "scene")[], personId: number, max: number): DeathAge | null {
  let standing = freshStanding(max);
  let fight: FightState | null = null;
  let age: Counting | null = null;
  const roundsOf = (a: Counting): number => a.before + (!fight ? 0 : a.on !== null ? a.came : Math.max(0, fight.round - a.last - 1));
  /** The count so far, with no turn to wait for: as a fight ends or a scene begins. */
  const closed = (a: Counting): Counting => ({ ...a, before: roundsOf(a), on: null, came: 0, last: 0 });
  for (const l of lines) {
    if (l === "scene") {
      // A new scene ends whatever fight was on.
      if (age) age = { ...closed(age), scene: true };
      fight = null;
      continue;
    }
    if (l.fight) {
      const was: FightState | null = fight;
      // The rounds of a fight that is over stay counted, and a new one begins its own count.
      if (age && (l.fight.type === "start" || l.fight.type === "end" || (l.fight.type === "leave" && l.fight.over))) age = closed(age);
      fight = applyFight(fight, l.fight);
      if (age && fight && age.on !== null) {
        const on = age.on;
        const began = (l.fight.type === "turn" || was?.turn !== fight.turn) && !fight.again && fight.turn === on;
        const passed = "skipped" in l.fight && l.fight.skipped.some((s) => s.personId === on);
        if (began || passed) age = { ...age, came: age.came + 1, last: fight.round };
        // Whoever had that turn is out of the fight: from here the round's number counts.
        if (!fight.fighters.some((f) => f.personId === on)) age = { ...age, before: age.before + age.came, on: null, came: 0 };
      }
    }
    for (const e of eventsIn(l)) {
      if (e.personId !== personId) continue;
      const was = standing.state;
      standing = applyEvent(standing, e);
      if (standing.state !== "dead") age = null;
      else if (was !== "dead") age = { scene: false, rested: false, ...(e.type === "damage" && e.gone ? { gone: e.gone } : {}), rounds: 0, before: 0, on: fight?.turn ?? null, came: 0, last: fight?.round ?? 0 };
    }
    if (l.rest && age) age = { ...age, rested: true };
  }
  return age ? { scene: age.scene, rested: age.rested, ...(age.gone ? { gone: age.gone } : {}), rounds: roundsOf(age) } : null;
}

const FOR = "Revivify is for a creature that has died within the last minute";

/** Why Revivify is not cast at somebody, or nothing when they died within the last minute. `age` is null for whoever is not dead. */
export function reviveWhy(who: string, age: DeathAge | null): string {
  if (!age) return `${who} is not dead, and ${FOR}.`;
  if (age.gone) return `${noBody(who)} ${REVIVIFY} is for a creature you touch.`;
  if (age.scene) return `${who} died before this scene began, and ${FOR}.`;
  if (age.rested) return `${who} died before the rest, and ${FOR}.`;
  if (age.rounds >= ROUNDS_A_MINUTE) return `${who} died ${age.rounds} rounds ago, and ${FOR}: ten rounds.`;
  return "";
}
