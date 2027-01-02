// A Frost Giant's War Cry (src/shared/rulebook-cries.ts; docs/rulebook.md R278). One line, which pays for it, and says
// what whoever it is for has of it.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { crySays, criesOf, deafTo, type Cry } from "../../shared/rulebook-cries.ts";
import { applyEvent, eventLine, type BookEvent } from "../../shared/rulebook-full.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { swarmKeeps } from "../../shared/rulebook-traits.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import { outOfReach } from "../../shared/rulebook-wards.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actsSpent, askedOf, spentWhy } from "./acts.ts";
import { beginRoll, dieOf, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { sceneIds, standingNow } from "./full.ts";
import { silencedNow } from "./hush.ts";
import { countedConditions } from "./light.ts";
import { isSwarm } from "./mends.ts";
import { sheetIn } from "./shape.ts";
import { cannotSee } from "./sight.ts";
import { vitalsNow } from "./used.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";

type Person = { id: number; name: string };

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);

export function isCry(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && criesOf(sheetIn(world, storyId, id)).some((x) => x.name === askedFor(raw));
}

/** Why it does nothing for one of those here, or "": "one creature of its choice that can see or hear it". */
export function cryFor(world: WorldDb, storyId: number, person: Person, target: Person): string {
  if (standingNow(world, storyId, target.id).state === "dead") return `${target.name} is dead.`;
  if (target.id === person.id) return "";
  const away = outOfReach(lastingNow(world, storyId), person, target);
  if (away) return away;
  const silent = silencedNow(world, storyId);
  const deaf = silent.has(person.id) || silent.has(target.id) || countedConditions(world, storyId, target.id).some((c) => ["deafened", "unconscious"].includes(bookCondition(c.name)?.key ?? ""));
  return deaf && cannotSee(world, storyId, target, person) !== undefined ? deafTo(target.name, person.name) : "";
}

/** Why it cannot be let out at all now, or "". */
export function cryWhy(world: WorldDb, storyId: number, person: Person, cry: Cry): string {
  const spent = spentWhy(cry, actsSpent(world, storyId, person.id));
  if (spent) return spent;
  const turn = turnLeftNow(world, storyId, person.id);
  if (!fightNow(world, storyId) || !turn) return "It is for a fight. Outside one the story tells it.";
  const stuck = countedConditions(world, storyId, person.id).find((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  return stuck ? `${stuck.name}: no Bonus Action.` : missing(turn.left, turn.mine, ["bonus"]);
}

export const cryViews = (world: WorldDb, storyId: number, person: Person): ActionView[] =>
  criesOf(sheetIn(world, storyId, person.id)).map((cry) => {
    const why = cryWhy(world, storyId, person, cry);
    const only = why ? [] : sceneIds(world, storyId).filter((id) => cryFor(world, storyId, person, { id, name: world.getPerson(id)?.name ?? "" }) === "");
    return {
      id: `${ACT_ID}${cry.name}`,
      name: cry.name,
      feature: cry.name,
      says: cry.text,
      takes: "bonus",
      costs: "a Bonus Action",
      asks: [{ kind: "target", label: "For whom", self: true, others: true, ...(why ? {} : { only }) }],
      why,
    };
  });

/** Somebody lets it out. `{ personId, action, target }`. */
export function useCry(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person, here, sheet } = askedOf(world, storyId, raw, opts);
  const cry = criesOf(sheet).find((x) => x.name === askedFor(raw));
  if (!cry) throw new UserError(`${person.name}'s sheet has no such action.`, 409);
  const why = cryWhy(world, storyId, person, cry);
  if (why) throw new UserError(`${person.name}: ${why}`, 409);
  const target = here.includes(Number(r.target)) ? world.getPerson(Number(r.target)) : undefined;
  if (!target) throw new UserError(`Say whom ${cry.name} is for.`);
  const no = cryFor(world, storyId, person, target);
  if (no) throw new UserError(no, 409);

  beginRoll("use", raw);
  const { count, sides, plus } = cry.gives;
  const dice = Array.from({ length: count }, () => dieOf(person.id, sides));
  const amount = dice.reduce((a, b) => a + b, plus);
  const before = standingNow(world, storyId, target.id);
  const had = before.temp;
  // "you decide whether to keep the ones you have or to gain the new ones": the app keeps whichever is more.
  const note = isSwarm(world, storyId, target.id) ? swarmKeeps(target.name) : had >= amount ? `${target.name} keeps the ${had} Temporary Hit Points they have: the ${amount} this gives are no more.` : "";
  const book: BookEvent = { type: "temp", personId: target.id, who: target.name, amount };
  const stood = { before, after: applyEvent(before, book), max: vitalsNow(world, storyId, target.id).hpMax };
  const use: UseRoll = {
    personId: person.id,
    who: person.name,
    action: `${ACT_ID}${cry.name}`,
    name: cry.name,
    spent: [],
    notes: note ? [note] : [],
    dice,
    sides,
    plus,
    total: amount,
    ...(note ? {} : { results: [{ book, stood }] }),
  };
  const paid = charge(world, storyId, person, ({ left, mine }) => ((lacks) => (lacks ? { problem: lacks } : { costs: ["bonus"] }))(missing(left, mine, ["bonus"])));
  const roll: DiceRoll = {
    label: "",
    sides: 0,
    rolled: 0,
    bonus: 0,
    total: 0,
    use,
    ...paid,
    gives: [{ what: "bold", personId: target.id, who: target.name, by: person.id, source: cry.name, until: "start" }],
  };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${person.name} uses ${cry.name}. ${crySays(person.name, target.name)} ${note || eventLine(book, stood)}`, data: roll });
  return roll;
}
