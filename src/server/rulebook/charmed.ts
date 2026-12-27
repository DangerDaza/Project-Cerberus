// Playing by the rule book, the Full way: whom someone will not harm, and what a roll of theirs ends.
//
// rules-glossary/rules-definitions/charmed-condition: "You can't attack the charmer or target the charmer with damaging
// abilities or magical effects." A line of the story that left the condition on someone says who did it, so the app
// knows the charmer and refuses the attack, the spell or the feature. A condition set by hand names nobody, and what
// it keeps them from stays the player's to hold to.

import type { WorldDb } from "../db/worlddb.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { brokenBy, charmersOf, sidesIn, type Given } from "../../shared/rulebook-lasting.ts";
import { countedConditions } from "./light.ts";
import { lastingNow, linesNow } from "./stance.ts";

/** Everyone who has this person Charmed now. Nobody, when they are proof against the condition as they stand. */
export function charmersNow(world: WorldDb, storyId: number, personId: number): number[] {
  const by = charmersOf(lastingNow(world, storyId), personId);
  if (by.length === 0) return by;
  return countedConditions(world, storyId, personId).some((c) => bookCondition(c.name)?.key === "charmed") ? by : [];
}

/** Why the app refuses it, for the player's screen. */
export const charmedWhy = (who: string, charmer: string, what: string): string => `${who} is Charmed by ${charmer}, and cannot ${what}.`;

/** What a turn the app played says when the only ones left to strike are those they will not harm. No condition is named: the narrator reads it. */
export const sparesWords = (who: string, charmer: string): string => `${who} will not raise a hand against ${charmer}.`;

const sources = (list: readonly Given[]): string[] => [...new Set(list.map((g) => g.source))];

/**
 * What a hiding gives up when whoever is hidden shows themselves, said with the roll that did it
 * (spells/spell-descriptions/invisibility: "The spell ends early immediately after the target makes an attack roll,
 * deals damage, or casts a spell"). `again`: what the same line gives them anew, which is not said to end.
 */
export function showsSays(world: WorldDb, storyId: number, person: { id: number; name: string }, again: readonly Given[] = []): string[] {
  const ended = lastingNow(world, storyId).filter((g) => g.shows && g.personId === person.id && !again.some((n) => n.personId === g.personId && n.what === g.what && n.source === g.source && n.by === g.by));
  return sources(ended).map((source) => `${source} ends for ${person.name}.`);
}

/** What damage from someone ends on whoever took it, said with the roll: "until you or your allies damage it" (Charm Person). */
export function breaksSays(world: WorldDb, storyId: number, dealerId: number, hurt: { id: number; name: string }): string[] {
  const on = lastingNow(world, storyId).filter((g) => g.allies && g.personId === hurt.id);
  if (on.length === 0) return [];
  const sides = sidesIn(linesNow(world, storyId));
  return sources(on.filter((g) => brokenBy(g, dealerId, (id) => sides.get(id)))).map((source) => `${source} ends on ${hurt.name}.`);
}
