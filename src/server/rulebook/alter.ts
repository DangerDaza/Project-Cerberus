// The Magic action of Alter Self (src/shared/rulebook-alter.ts; docs/rulebook.md R285): one line, which pays for it and
// puts another option where the one they had was. The spell goes on, and lasts as long as it did.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { ALTER_AGAIN, ALTER_AGAIN_TEXT, ALTER_SELF, alteredOf, alteredSays, altersFrom } from "../../shared/rulebook-alter.ts";
import type { ActionView, UseRoll } from "../../shared/rulebook-classes.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { askedOf } from "./acts.ts";
import { offOf } from "./clings.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { charge, lastingNow, turnLeftNow } from "./stance.ts";

const ID = `${ACT_ID}${ALTER_AGAIN}`;
const mine = (world: WorldDb, storyId: number, personId: number): Given | undefined => alteredOf(lastingNow(world, storyId), personId);

export function isAlter(world: WorldDb, storyId: number, raw: unknown): boolean {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  return r.action === ID && mine(world, storyId, Number(r.personId)) !== undefined;
}

export function alterViews(world: WorldDb, storyId: number, person: { id: number; name: string }): ActionView[] {
  const now = mine(world, storyId, person.id);
  if (!now) return [];
  const turn = turnLeftNow(world, storyId, person.id);
  return [
    {
      id: ID,
      name: ALTER_AGAIN,
      feature: ALTER_SELF,
      says: ALTER_AGAIN_TEXT,
      takes: "action",
      costs: "a Magic action",
      asks: [{ kind: "choice", label: "What it becomes", options: altersFrom(now.word).map((form) => ({ id: form, name: form })) }],
      why: turn ? missing(turn.left, turn.mine, ["magic"]) : "",
    },
  ];
}

/** Somebody takes another option. `{ personId, action, choice }`. */
export function useAlter(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, r, person } = askedOf(world, storyId, raw, opts);
  const now = mine(world, storyId, person.id);
  if (!now) throw new UserError(`${person.name} does not hold ${ALTER_SELF}.`, 409);
  const form = altersFrom(now.word).find((f) => f === r.choice);
  if (!form) throw new UserError(`Say what it becomes: ${altersFrom(now.word).join(", ")}.`);

  beginRoll("use", raw);
  const paid = charge(world, storyId, person, ({ left, mine: uses }) => ((lacks) => (lacks ? { problem: lacks } : { costs: ["magic"] }))(missing(left, uses, ["magic"])));
  const use: UseRoll = { personId: person.id, who: person.name, action: ID, name: ALTER_AGAIN, spent: [], notes: [] };
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid, lifts: offOf(lastingNow(world, storyId), now), gives: [{ ...now, word: form }] };
  writeRoll(world, { storyId, sceneId: scene.id, text: `Special action. ${alteredSays(person.name, form)}`, data });
  return data;
}
