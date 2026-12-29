// Eating a berry of Goodberry, in a world played the Full way (src/shared/rulebook-berries.ts, docs/rulebook.md R145).
//
// It is one more thing that happens to somebody's Hit Points, so it is asked for at that door (full.ts) and its line
// is one of those: the Hit Point restored, the casting's count written anew one lower, and in a fight the Bonus
// Action it took.

import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { BERRY_HEALS, berriesHeld, berriesOf, berryDown, berryEaten, berryEats, berryFrom, berryLeft, berryMay, berryNone, berryNotTheirs, berryOtherSide, berryWhole } from "../../shared/rulebook-berries.ts";
import { applyEvent, eventLine, standingOf, type BookEvent } from "../../shared/rulebook-full.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, sceneIds } from "./full.ts";
import { countedConditions } from "./light.ts";
import { charge, lastingNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

/**
 * Somebody in the scene eats a berry: their own, the one named in `from`, or that of the first holder here who would
 * hand them one. "A creature can take a Bonus Action to eat one berry": whoever is down or can take no Bonus Action
 * eats none, and in a fight it is the Bonus Action of their own turn.
 */
export function eatBerry(world: WorldDb, storyId: number, sceneId: number, person: { id: number; name: string }, r: Record<string, unknown>, raw: unknown): DiceRoll {
  const on = lastingNow(world, storyId);
  const here = sceneIds(world, storyId);
  const may = berryMay(here, fightNow(world, storyId)?.fighters, person.id);
  let holderId: number | null;
  if (r.from !== undefined && r.from !== null) {
    const named = typeof r.from === "number" && Number.isInteger(r.from) ? world.getPerson(r.from) : undefined;
    if (!named) throw new UserError("Say whose berry it is.", 404);
    if (!here.includes(named.id)) throw new UserError(`${named.name} is not in the scene.`);
    if (berriesHeld(on, named.id) === 0) throw new UserError(berryNotTheirs(named.name), 409);
    if (named.id !== person.id && !may(named.id)) throw new UserError(berryOtherSide(person.name, named.name), 409);
    holderId = named.id;
  } else holderId = berryFrom(on, person.id, may);
  const holder = holderId === null ? undefined : world.getPerson(holderId);
  if (!holder) throw new UserError(berryNone(person.name), 409);
  const held = berriesHeld(on, holder.id);
  // The casting that ends first is eaten from first.
  const batch = berriesOf(on, holder.id)[0]!;

  const max = vitalsNow(world, storyId, person.id).hpMax;
  const before = standingOf(bookEvents(world, storyId), person.id, max);
  if (before.state !== "up") throw new UserError(berryDown(person.name, before.state === "dead"), 409);
  const stuck = countedConditions(world, storyId, person.id)
    .map((c) => c.name)
    .find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);

  beginRoll("hp", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    const problem = missing(left, mine, ["bonus"]);
    return problem ? { problem } : { costs: ["bonus"] };
  });
  const event: BookEvent = { type: "heal", personId: person.id, who: person.name, amount: BERRY_HEALS, max };
  const stood = { before, after: applyEvent(before, event), max };
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, book: event, stood, gives: [berryEaten(batch)], ...paid };
  const came = before.hp >= max ? berryWhole(person.name) : eventLine(event, stood);
  writeRoll(world, { storyId, sceneId, text: `${berryEats(person.name, holder.name)} ${came} ${berryLeft(holder.name, held - 1)}`, data: roll });
  return roll;
}
