// What an Aboleth's mucus leaves on somebody's skin, once it has been dry for ten minutes (docs/rulebook.md R287).
//
// monsters-a-z/aboleth: "While the cursed creature is outside a body of water, the creature takes 6 (1d12) Acid damage at
// the end of every 10 minutes unless moisture is applied to its skin before those minutes have passed." Whether anybody
// did that is a thing of the story, and no clock of the app's knows it: it is pressed for the ten minutes in which
// nobody did. The rest of the curse is asked for where it counts: who heals (mends.ts) and who breathes water
// (src/shared/rulebook-gills.ts).

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import type { ActionView } from "../../shared/rulebook-classes.ts";
import { DRY, DRY_LONG, dryText, dryWhy } from "../../shared/rulebook-curses.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { dieOf } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { changeHitPoints, standingNow } from "./full.ts";
import { lastingNow } from "./stance.ts";

type Person = { id: number; name: string };

const slimeOn = (world: WorldDb, storyId: number, personId: number): Given | undefined => lastingNow(world, storyId).find((g) => g.personId === personId && g.curse?.dries !== undefined);

export function isDry(world: WorldDb, storyId: number, raw: unknown): boolean {
  const r = (raw ?? {}) as { personId?: unknown; action?: unknown };
  return r.action === `${ACT_ID}${DRY}` && slimeOn(world, storyId, Number(r.personId)) !== undefined;
}

export function dryViews(world: WorldDb, storyId: number, person: Person): ActionView[] {
  const on = slimeOn(world, storyId, person.id);
  if (!on || standingNow(world, storyId, person.id).state === "dead") return [];
  return [{ id: `${ACT_ID}${DRY}`, name: DRY, feature: on.source, says: dryText(on.source, on.curse!.dries!), takes: "free", costs: "", asks: [], why: fightNow(world, storyId) ? DRY_LONG : "" }];
}

/** Ten minutes went by with their skin dry. `{ personId, action }`. */
export function useDry(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const person = world.getPerson(Number((raw as { personId?: unknown }).personId));
  const on = person && slimeOn(world, storyId, person.id);
  if (!person || !on) throw new UserError("Nothing of the kind is on them.", 409);
  if (fightNow(world, storyId)) throw new UserError(DRY_LONG, 409);
  const { count, sides } = on.curse!.dries!;
  const dice = Array.from({ length: count }, () => dieOf(person.id, sides));
  return changeHitPoints(world, storyId, { personId: person.id, action: "damage", amount: dice.reduce((a, b) => a + b, 0), kind: "Acid" }, { ...opts, why: [dryWhy(on.source, dice, sides)], from: on.source });
}
