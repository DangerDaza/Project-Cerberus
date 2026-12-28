// A Monk's Self-Restoration as their turn ends in a fight (docs/rulebook.md R94): "you can remove one of the
// following conditions from yourself at the end of each of your turns: Charmed, Frightened, or Poisoned." The app
// does it for them when the turn is ended, unless they chose one under Features in that turn already.

import { bookCondition } from "../../shared/rulebook-play.ts";
import type { FightState } from "../../shared/rulebook-fight.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import { SELF_RESTORATION, restorable, restoresSelf } from "../../shared/rulebook-proof.ts";
import { UserError } from "../errors.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { standingIn } from "./full.ts";
import { countedConditions, sheetOf } from "./light.ts";
import { useFeature } from "./uses.ts";

/** Called before the turn passes, after the saving throws that are made again as it ends. */
export function restoresAtTurnEnd(world: WorldDb, storyId: number, state: FightState): void {
  const personId = state.turn;
  if (!restoresSelf(classStateOf(sheetOf(world, personId)))) return;
  // Someone who is down wills nothing.
  if (standingIn(world, storyId, personId).standing.state !== "up") return;
  const has = restorable(countedConditions(world, storyId, personId).flatMap((c) => bookCondition(c.name)?.key ?? []));
  if (has.length === 0) return;
  try {
    useFeature(world, storyId, { personId, action: SELF_RESTORATION, choice: has[0] }, { writing: false, auto: true });
  } catch (err) {
    // The turn has had it already, or they are no longer in the scene: the turn passes all the same.
    if (!(err instanceof UserError)) throw err;
  }
}
