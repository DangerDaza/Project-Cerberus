// The Help action in a fight of a world played the Full way (src/shared/rulebook-help.ts, docs/rulebook.md R142).
//
// It is one dice line with no die in it, made of the same parts as a grab (grapple.ts): who did it, the action it
// cost, and what it left on the enemy. It is asked for as one more thing done with the hands, so the line is made
// again and taken back as those are.

import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import type { UseRoll } from "../../shared/rulebook-classes.ts";
import { standingOf } from "../../shared/rulebook-full.ts";
import { HELP, HELP_ID, helpGiven, helpLine, helpNoEnemy, helpTooFar } from "../../shared/rulebook-help.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { mapAim } from "./attack.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, requireFull, sceneIds } from "./full.ts";
import { countedConditions } from "./light.ts";
import { charge, stanceNow, turnLeftNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Somebody takes the Help action against an enemy: "You momentarily distract an enemy within 5 feet of you, giving
 * Advantage to the next attack roll by one of your allies against that enemy."
 * `{ personId, targetId, does: "help" }`: who helps, and which enemy they distract.
 */
export function helpOut(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  const target = world.getPerson(whole(r.targetId));
  if (!scene || !person || !target || person.id === target.id) throw new UserError("Say who helps, and which enemy they distract.", 404);
  const here = sceneIds(world, storyId);
  for (const p of [person, target]) if (!here.includes(p.id)) throw new UserError(`${p.name} is not in the scene.`);
  // Without turns there is nothing for it to last by, and no attack roll it would wait for.
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = (id: number): string | undefined => fighters.find((f) => f.personId === id)?.side;
  for (const p of [person, target]) if (side(p.id) === undefined) throw new UserError(`${p.name} is not in a fight. Outside one, tell it in the story, and a check settles it.`, 409);
  if (side(person.id) === side(target.id)) throw new UserError(helpNoEnemy(person.name, target.name), 409);

  const events = bookEvents(world, storyId);
  const stands = (id: number) => standingOf(events, id, vitalsNow(world, storyId, id).hpMax).state;
  const state = stands(person.id);
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);
  // A companion does only what it is told in its holder's turn, and what it can be told is under "Features".
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  if (holder) throw new UserError(`${person.name} does only what ${holder.name} can tell it to, and this is none of it.`, 409);
  if (stands(target.id) === "dead") throw new UserError(`${target.name} is dead already.`, 409);

  // "an enemy within 5 feet of you": on a map the squares say so. Off one, taking it is the player's word that they
  // have walked up, as a blow by hand is; whoever cannot walk is held to who is within their reach already.
  const far = mapAim(world, storyId, person.id, target, { span: "" }, "melee");
  if (far?.problem) throw new UserError(far.problem, 409);
  if (!far && !stanceNow(world, storyId).near.get(person.id)?.has(target.id) && vitalsNow(world, storyId, person.id).speed <= 0) throw new UserError(helpTooFar(person.name, target.name), 409);

  beginRoll("grab", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    const problem = missing(left, mine, ["action"]);
    return problem ? { problem } : { costs: ["action"] };
  });
  const use: UseRoll = { personId: person.id, who: person.name, action: HELP_ID, name: HELP, spent: [], notes: [] };
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, gives: [helpGiven(person, target)] };
  writeRoll(world, { storyId, sceneId: scene.id, text: helpLine(person.name, target.name), data });
  return data;
}
