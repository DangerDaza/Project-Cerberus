// Closing a wound that goes on bleeding, in a fight of a world played the Full way (src/shared/rulebook-wound.ts, docs/rulebook.md R262).

import { useSaveLine } from "../../shared/rulebook-classes.ts";
import { ABILITY_NAME } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { STANCH, STANCH_ID, noWound, stanchSays, woundOn } from "../../shared/rulebook-wound.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { mapAim } from "./attack.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { roll, toldToFree } from "./grapple.ts";
import { doer } from "./mind.ts";
import { lastingNow, pay, turnLeftNow } from "./stance.ts";

/**
 * Somebody closes the wound they bleed from, or that of somebody beside them: `{ personId, targetId, does: "stanch" }`,
 * `targetId` being themselves when left out. It takes their action, and the check says whether it is closed.
 */
export function stanch(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const asked = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const { scene, person, target } = doer(world, storyId, { ...asked, targetId: asked.targetId ?? asked.personId }, opts);
  const wound = woundOn(lastingNow(world, storyId), target.id);
  if (!wound) throw new UserError(noWound(target.name), 409);
  const far = person.id === target.id ? undefined : mapAim(world, storyId, person.id, target, { span: "" }, "melee");
  if (far?.problem) throw new UserError(far.problem, 409);
  beginRoll("grab", raw);
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  const paid = holder ? toldToFree(world, storyId, holder, person) : pay(world, storyId, person, "action");
  const check = roll(world, storyId, person, "check", wound.stanch ?? 0, "", wound.by, [{ ability: "wis", skill: "medicine" }]);
  const data: DiceRoll = {
    label: "",
    sides: 0,
    rolled: 0,
    bonus: 0,
    total: 0,
    use: { personId: person.id, who: person.name, action: STANCH_ID, name: STANCH, spent: [], notes: [], saves: [check] },
    ...paid,
    ...(check.success ? { lifts: [{ personId: target.id, what: "bleeding" }] } : {}),
  };
  writeRoll(world, { storyId, sceneId: scene.id, text: `${useSaveLine(check, ABILITY_NAME[check.ability])} ${stanchSays(person.name, target.name, check.success)}`, data });
  return data;
}
