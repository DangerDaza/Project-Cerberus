// The Dodge action, held to the book's own words (docs/rulebook.md R138). Who guards themselves is read from the
// fight's lines (`guard` on a stance, src/shared/rulebook-tell.ts): told the narrator, a Monk's Patient Defense, a
// companion told to, and whoever the app has guard. This says what that is worth at the moment of a roll.
//
// rules-glossary/rules-definitions/dodge-action: "If you take the Dodge action, you gain the following benefits:
// until the start of your next turn, any attack roll made against you has Disadvantage if you can see the attacker,
// and you make Dexterity saving throws with Advantage." And: "You lose these benefits if you have the Incapacitated
// condition or if your Speed is 0."

import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { standingOf } from "../../shared/rulebook-full.ts";
import { pinned } from "../../shared/rulebook-lasting.ts";
import { incapacitated } from "../../shared/rulebook-play.ts";
import { DODGE_WORDS, type Stance } from "../../shared/rulebook-tell.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { bookEvents } from "./full.ts";
import { countedConditions } from "./light.ts";
import { cannotSee } from "./sight.ts";
import { lastingNow, stanceNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

/**
 * Why guarding themselves is worth nothing to them now, in words with no full stop, or nothing: "You lose these
 * benefits if you have the Incapacitated condition or if your Speed is 0."
 */
export function dodgeLost(world: WorldDb, storyId: number, person: { id: number; name: string }): string {
  const vitals = vitalsNow(world, storyId, person.id);
  // Whoever is at 0 Hit Points is Unconscious, and so Incapacitated.
  const names = conditionsFor(countedConditions(world, storyId, person.id).map((c) => c.name), standingOf(bookEvents(world, storyId), person.id, vitals.hpMax));
  if (incapacitated(names)) return DODGE_WORDS.helpless(person.name);
  if (vitals.speed === 0 || pinned(lastingNow(world, storyId), person.id)) return DODGE_WORDS.still(person.name);
  return "";
}

/** Whether they guard themselves now, and have something of it. */
export function dodgesNow(world: WorldDb, storyId: number, person: { id: number; name: string }, stance: Stance = stanceNow(world, storyId)): boolean {
  return stance.guard.has(person.id) && dodgeLost(world, storyId, person) === "";
}

/**
 * Why an attack roll against somebody who guards themselves has no Disadvantage for it, or nothing when it has: the
 * benefit is lost, or they cannot see who attacks ("if you can see the attacker").
 */
export function dodgeIdle(world: WorldDb, storyId: number, person: { id: number; name: string }, by: number): string {
  const why = dodgeLost(world, storyId, person) || cannotSee(world, storyId, person, { id: by, name: world.getPerson(by)?.name ?? "them" });
  return why ? DODGE_WORDS.idle(person.name, why) : "";
}
