// Whoever is in somebody's body, in a world played the Full way (src/shared/rulebook-possess.ts; docs/rulebook.md R276):
// how they leave it, and what has them out of it. That they go into it is an action of a stat block like any other
// (acts.ts).
//
// Leaving is a button of its own. That a body can carry them no longer is a line of its own, and the app's doing:
// `began` says so, and "Take it back" passes over it.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { LEAVE, LEAVE_TEXT, LIMP, bodyOf, endsSays, limpSays, type Ends } from "../../shared/rulebook-possess.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { withstood } from "../../shared/rulebook-song.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { askedOf } from "./acts.ts";
import { offOf, tells } from "./clings.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { standingIn, standingNow } from "./full.ts";
import { countedConditions } from "./light.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";

type Person = { id: number; name: string };

const nameOf = (world: WorldDb, id: number): string => world.getPerson(id)?.name ?? "";

/** Why a body does nothing of what whoever is in it wants, or nothing. */
export function limpWhy(world: WorldDb, storyId: number, personId: number): string {
  const body = bodyOf(lastingNow(world, storyId), personId);
  if (!body) return "";
  // Knocked out is told by how they stand, and by no condition of its own.
  const why = standingNow(world, storyId, body.personId).state === "out" ? "Unconscious" : countedConditions(world, storyId, body.personId).find((c) => LIMP.includes(bookCondition(c.name)?.key ?? ""))?.name.trim();
  return why ? limpSays(why, nameOf(world, body.personId), nameOf(world, personId)) : "";
}

/** What goes as a possession does, and that whoever had their body back is proof against it for a day: "the target is immune to this ghost's Possession for 24 hours." */
export const ended = (world: WorldDb, storyId: number, g: Given): { lifts: Lift[]; gives: Given[] } => ({
  lifts: offOf(lastingNow(world, storyId), g),
  gives: [withstood({ personId: g.personId, who: nameOf(world, g.personId), by: g.by, source: g.source }, world.currentScene(storyId)?.storyTime)],
});

/** Whether a request is to leave a body. */
export function isLeave(world: WorldDb, storyId: number, raw: unknown): boolean {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  return r.action === `${ACT_ID}${LEAVE}` && bodyOf(lastingNow(world, storyId), Number(r.personId)) !== undefined;
}

/** The button for it. */
export function leaveViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  if (!bodyOf(lastingNow(world, storyId), person.id)) return [];
  const turn = turnLeftNow(world, storyId, person.id);
  return [{ id: `${ACT_ID}${LEAVE}`, name: LEAVE, feature: LEAVE, says: LEAVE_TEXT, takes: "bonus", costs: "a Bonus Action", asks: [], why: turn ? missing(turn.left, turn.mine, ["bonus"]) : "" }];
}

/** Somebody leaves the body they are in, "as a Bonus Action". `{ personId, action }`. */
export function useLeave(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, person } = askedOf(world, storyId, raw, opts);
  const body = bodyOf(lastingNow(world, storyId), person.id);
  if (!body) throw new UserError(`${person.name} is in nobody's body.`, 409);
  beginRoll("use", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: ["bonus"] }))(missing(left, mine, ["bonus"])));
  const use: UseRoll = { personId: person.id, who: person.name, action: `${ACT_ID}${LEAVE}`, name: LEAVE, spent: [], notes: [] };
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, ...ended(world, storyId, body) };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${endsSays(person.name, nameOf(world, body.personId), "leaves")}`, data: roll });
  return roll;
}

/** Writes that a possession is over, for whatever ended it. */
export function endsPossession(world: WorldDb, storyId: number, g: Given, how: Ends): void {
  tells(world, storyId, endsSays(nameOf(world, g.by), nameOf(world, g.personId), how), ended(world, storyId, g));
}

/** "The possession lasts until the body drops to 0 Hit Points": and no longer than whoever has it is there to have it. */
export function settlePossessions(world: WorldDb, storyId: number): void {
  for (const g of lastingNow(world, storyId).filter((x) => x.what === "possessed")) {
    // Knocked out at 1 Hit Point is not down at 0: whoever is in there has a body that cannot move, and comes out of it by themselves.
    if (!["up", "out"].includes(standingIn(world, storyId, g.personId).standing.state)) endsPossession(world, storyId, g, "falls");
    else if (standingNow(world, storyId, g.by).state !== "up") endsPossession(world, storyId, g, "drops");
  }
}
