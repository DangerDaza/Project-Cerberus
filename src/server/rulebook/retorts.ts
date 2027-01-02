// The Reactions of a stat block that turn a blow aside (src/shared/rulebook-retorts.ts; docs/rulebook.md R230): what
// each looks like among somebody's features, and the line one makes. When it is taken, and what it does to the blow,
// is the business of whatever answers a blow (answer.ts).

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { attacksOf } from "../../shared/rulebook-attack.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import { droppedFor } from "../../shared/rulebook-heat-metal.ts";
import { retortsOf, type Retort } from "../../shared/rulebook-retorts.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { actsSpent, askedOf, spentWhy } from "./acts.ts";
import { noTape, writeRoll } from "./dice.ts";
import { sheetIn } from "./shape.ts";
import { charge, lastingNow } from "./stance.ts";
import { wieldable } from "./wield.ts";

type Person = { id: number; name: string };

const WAITS = "It answers a blow: the fight stops as one lands, and offers it there.";

const askedFor = (raw: unknown): string => ((id) => (typeof id === "string" && id.startsWith(ACT_ID) ? id.slice(ACT_ID.length) : ""))((raw as { action?: unknown } | null)?.action);

/** Whether a request is for one of these. */
export function isRetort(world: WorldDb, storyId: number, raw: unknown): boolean {
  const id = Number((raw as { personId?: unknown } | null)?.personId);
  return world.getPerson(id) !== undefined && retortsOf(sheetIn(world, storyId, id)).some((x) => x.name === askedFor(raw));
}

/** The one of them by this name that somebody can take now: it is not used up, and they hold something to turn a blow with. */
export function retortNow(world: WorldDb, storyId: number, person: Person, name: string): Retort | undefined {
  const sheet = sheetIn(world, storyId, person.id);
  const retort = retortsOf(sheet).find((x) => x.name === name);
  if (!retort || spentWhy(retort, actsSpent(world, storyId, person.id))) return undefined;
  const on = lastingNow(world, storyId);
  const armed = attacksOf(sheet).some((a) => a.reach !== "ranged" && !droppedFor(on, person.id, a) && wieldable(world, person, sheet, a));
  return armed ? retort : undefined;
}

/** What each of them looks like on the screen where class features are used. None is pressed there. */
export function retortViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  return retortsOf(sheetIn(world, storyId, person.id)).map((x) => ({ id: `${ACT_ID}${x.name}`, name: x.name, feature: x.name, says: x.text, takes: "reaction", costs: "a Reaction", asks: [], why: WAITS }));
}

/** Somebody takes one of them, at the blow the app holds for it. The attack is made again after, with what it did in it. */
export function useRetort(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean; answering?: true }): DiceRoll {
  const { scene, person } = askedOf(world, storyId, raw, opts);
  if (!opts.answering) throw new UserError(`${person.name}: ${WAITS}`, 409);
  const retort = retortNow(world, storyId, person, askedFor(raw));
  if (!retort) throw new UserError(`${person.name} cannot do that now.`, 409);
  // It is made for the blow that waits, and is not thrown again by itself.
  noTape();
  const use: UseRoll = {
    personId: person.id,
    who: person.name,
    action: `${ACT_ID}${retort.name}`,
    name: retort.name,
    spent: [],
    answer: { guard: retort.guard },
    notes: [`${retort.guard} more Armor Class, against this attack alone.`],
  };
  const paid = charge(world, storyId, person, ({ left }) => (left.reaction ? { costs: ["reaction"] } : { problem: "Their Reaction is used until their next turn." }));
  const roll: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Reaction. ${person.name} uses ${retort.name}. ${person.name} brings a weapon up against the blow.`, data: roll });
  return roll;
}
