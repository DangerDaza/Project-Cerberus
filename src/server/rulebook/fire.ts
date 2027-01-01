// Putting out a fire on somebody, in a fight of a world played the Full way (src/shared/rulebook-fire.ts, docs/rulebook.md R219).

import { DOUSE, DOUSE_ID, douseSays, notBurning, onFire } from "../../shared/rulebook-fire.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { mapAim } from "./attack.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { toldToFree } from "./grapple.ts";
import { countedConditions } from "./light.ts";
import { doer } from "./mind.ts";
import { keptOff } from "./proof.ts";
import { lastingNow, pay, turnLeftNow } from "./stance.ts";

/**
 * Somebody puts out the fire on themselves, going to the ground for it, or on somebody beside them:
 * `{ personId, targetId, does: "douse" }`, `targetId` being themselves when left out.
 */
export function douse(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const asked = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const { scene, person, target } = doer(world, storyId, { ...asked, targetId: asked.targetId ?? asked.personId }, opts);
  if (!onFire(lastingNow(world, storyId), target.id)) throw new UserError(notBurning(target.name), 409);
  const own = person.id === target.id;
  const far = own ? undefined : mapAim(world, storyId, person.id, target, { span: "" }, "melee");
  if (far?.problem) throw new UserError(far.problem, 409);
  beginRoll("grab", raw);
  // A companion does it at a word from whoever it serves, as it gets out of a grip (docs/rulebook.md R79).
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  const paid = holder ? toldToFree(world, storyId, holder, person) : pay(world, storyId, person, "action");
  const falls = own && !countedConditions(world, storyId, person.id).some((c) => bookCondition(c.name)?.key === "prone") && !keptOff(world, storyId, person.id, "prone");
  const gives: Given[] = falls ? [{ what: "prone", personId: person.id, who: person.name, by: person.id, source: DOUSE, until: "fight" }] : [];
  const data: DiceRoll = {
    label: "",
    sides: 0,
    rolled: 0,
    bonus: 0,
    total: 0,
    use: { personId: person.id, who: person.name, action: DOUSE_ID, name: DOUSE, spent: [], notes: [] },
    ...paid,
    ...(gives.length > 0 ? { gives } : {}),
    lifts: [{ personId: target.id, what: "burning" }],
  };
  writeRoll(world, { storyId, sceneId: scene.id, text: douseSays(person.name, target.name, falls), data });
  return data;
}
