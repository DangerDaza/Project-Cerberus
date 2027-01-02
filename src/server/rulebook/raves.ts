// A golem goes berserk (docs/rulebook.md R250).
//
// monsters-a-z/clay-golem: "Whenever the golem starts its turn Bloodied, roll 1d6. On a 6, the golem goes berserk. On
// each of its turns while berserk, the golem attacks the nearest creature it can see." A friend as well as an enemy. The
// die is thrown as its turn begins (breakfree.ts, `turnBegins`), whom it goes for is asked as the app plays the turn
// (fight.ts, `playTurn`), and a hand-played one is refused anybody else (attack.ts). When it is over is read from the
// lines (src/shared/rulebook-lasting.ts).

import { standOf } from "../../shared/rulebook-board.ts";
import type { Fighter } from "../../shared/rulebook-fight.ts";
import { bloodied, canAct } from "../../shared/rulebook-full.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { feetApart } from "../../shared/rulebook-map.ts";
import { ravesSays, ravesWhy, traitOf } from "../../shared/rulebook-traits.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { tells } from "./clings.ts";
import { dieOf } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { sceneIds, standingIn, standingNow } from "./full.ts";
import { sheetIn } from "./shape.ts";
import { unseenNow } from "./sight.ts";
import { lastingNow, stanceNow } from "./stance.ts";

export const raves = (on: readonly Given[], personId: number): boolean => on.some((g) => g.what === "berserk" && g.personId === personId);

/** As a turn of theirs begins: a d6, when they are Bloodied and not berserk yet. */
export function ravesBegins(world: WorldDb, storyId: number, personId: number): void {
  const trait = traitOf(sheetIn(world, storyId, personId), "raves");
  if (!trait || raves(lastingNow(world, storyId), personId)) return;
  const { standing, max } = standingIn(world, storyId, personId);
  const who = world.getPerson(personId)?.name ?? "";
  if (!canAct(standing) || !bloodied(standing, max)) return;
  const d = dieOf(personId, 6);
  tells(world, storyId, `${trait.name}. ${ravesSays(who, d)}`, d === 6 ? { gives: [{ what: "berserk", personId, who, by: personId, source: trait.name, until: "fight" }] } : {});
}

/** The nearest creature somebody can see and get at, whichever side it is on. Whoever is down is passed over, as in every turn the app plays. */
export function nearestTo(world: WorldDb, storyId: number, personId: number, may: (id: number) => boolean = () => true): Fighter | undefined {
  const here = sceneIds(world, storyId);
  const board = boardNow(world, storyId);
  const stance = stanceNow(world, storyId);
  const me = board && standOf(board, personId);
  const feet = (id: number): number => {
    const at = board && standOf(board, id);
    return me && at ? feetApart(me, at) : stance.near.get(personId)?.has(id) ? 0 : 1;
  };
  return (fightNow(world, storyId)?.fighters ?? [])
    .filter((f) => f.personId !== personId && here.includes(f.personId) && canAct(standingNow(world, storyId, f.personId)) && !stance.hidden.has(f.personId) && !unseenNow(world, storyId, personId, f.personId) && may(f.personId))
    .reduce<Fighter | undefined>((best, f) => (best && feet(best.personId) <= feet(f.personId) ? best : f), undefined);
}

/** Why somebody berserk cannot strike at this one in a turn of theirs, or nothing. As near as the nearest is near enough. */
export function strayWhy(world: WorldDb, storyId: number, attacker: { id: number; name: string }, targetId: number): string {
  if (fightNow(world, storyId)?.turn !== attacker.id || !raves(lastingNow(world, storyId), attacker.id)) return "";
  const near = nearestTo(world, storyId, attacker.id);
  if (!near || near.personId === targetId) return "";
  const board = boardNow(world, storyId);
  const [me, it, other] = [attacker.id, near.personId, targetId].map((id) => board && standOf(board, id));
  if (me && it && other && feetApart(me, other) <= feetApart(me, it)) return "";
  return ravesWhy(attacker.name, near.name);
}
