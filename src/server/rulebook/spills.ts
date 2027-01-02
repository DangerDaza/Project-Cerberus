// Ball Bearings, Caltrops and a Hunting Trap laid on the map of a fight (src/shared/rulebook-spills.ts, docs/rulebook.md
// R238): where each may lie, and what the line of laying one keeps.
//
// From then on they are an area like a spell's that stays (zones.ts): the squares say who comes into it, and the area
// asks its saving throw of them (area.ts).

import { heightOf, passesOver } from "../../shared/rulebook-aloft.ts";
import { standOf, type Board } from "../../shared/rulebook-board.ts";
import type { Carrying } from "../../shared/rulebook-carried.ts";
import { givenFrom } from "../../shared/rulebook-leaves.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { AreaAt, Square, Stand } from "../../shared/rulebook-map.ts";
import { SPILLS, spillLeaves, spillName, type Spill } from "../../shared/rulebook-spills.ts";
import { outside } from "../../shared/rulebook-wards.ts";
import { areaAt, bestSpill, isIn, spillArea, spillWhy, squaresIn } from "../../shared/rulebook-zone.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow } from "./board.ts";
import { fightNow } from "./fight.ts";
import { standingIn } from "./full.ts";
import { lastingNow } from "./stance.ts";
import { withinOf } from "./zones.ts";

interface Who {
  id: number;
  name: string;
}

/** Why somebody can lay nothing at all now, or where they stand and who stands about them. */
function ground(world: WorldDb, storyId: number, person: Who): { why: string } | { board: Board; me: Stand; there: Stand[]; foes: Stand[] } {
  const fight = fightNow(world, storyId);
  const mine = fight?.fighters.find((f) => f.personId === person.id);
  if (!fight || !mine) return { why: "It is laid on the map of a fight. Outside one, say in the story where it goes." };
  const board = boardNow(world, storyId);
  const me = board && standOf(board, person.id);
  if (!board || !me) return { why: "This fight has no map to lay it on. Say in the story where it goes." };
  const on = lastingNow(world, storyId);
  if (outside(on, person.id)) return { why: `${person.name} is nowhere near the ground.` };
  const alive = fight.fighters.filter((f) => standingIn(world, storyId, f.personId).standing.state !== "dead");
  const stands = (list: typeof alive): Stand[] => list.flatMap((f) => standOf(board, f.personId) ?? []);
  return { board, me, there: stands(alive), foes: stands(alive.filter((f) => f.side !== mine.side && standingIn(world, storyId, f.personId).standing.state === "up")) };
}

/** Why one of them cannot be laid from as high up as somebody is, or nothing. */
const tooHighUp = (world: WorldDb, storyId: number, person: Who, s: Spill): string => {
  const up = heightOf(lastingNow(world, storyId), person.id);
  return up > s.within ? `${person.name} is ${up} feet up, and it is laid on ground within ${s.within} feet of them.` : "";
};

/** What the list of uses has to know of the ground: why nothing can be laid, or where each goes when nobody says. */
export function laysNow(world: WorldDb, storyId: number, person: Who): NonNullable<Carrying["lays"]> {
  const g = ground(world, storyId, person);
  if ("why" in g) return { why: g.why, at: {} };
  const at: Record<string, AreaAt> = {};
  for (const s of SPILLS) {
    const best = tooHighUp(world, storyId, person, s) ? null : bestSpill(g.board.ground, g.me, s, g.there, g.foes);
    if (best) at[s.name] = best;
  }
  return { why: "", at };
}

/**
 * What the line of laying one leaves: the thing itself on the map, and, on whoever stands there already, that they do.
 * They came into nothing, so it asks nothing of them for as long as they stay.
 */
export function spills(world: WorldDb, storyId: number, person: Who, name: string, point?: Square): Given[] {
  const s = SPILLS.find((x) => x.name === name)!;
  const g = ground(world, storyId, person);
  if ("why" in g) throw new UserError(g.why, 409);
  const high = tooHighUp(world, storyId, person, s);
  if (high) throw new UserError(high, 409);
  const at = point ? areaAt(spillArea(s), g.me, point) : bestSpill(g.board.ground, g.me, s, g.there, g.foes);
  if (!at) throw new UserError(`There is no free ground for it within ${s.within} feet of ${person.name}.`, 409);
  const why = spillWhy(g.board.ground, g.me, s, at, g.there);
  if (why) throw new UserError(why, 409);
  const on = lastingNow(world, storyId);
  const source = spillName(s.name, on.flatMap((x) => (x.what === "lays" ? [x.source] : [])));
  const lies: Given = { ...givenFrom([spillLeaves(s)], { personId: person.id, who: person.name, speed: 0 }, person.id, source, { ability: "dex", dc: s.dc })[0]!, at };
  const squares = squaresIn(g.board.ground, at);
  const stands = g.there.filter((o) => isIn(squares, o) && !passesOver(on, source, o.personId));
  return [lies, ...stands.flatMap((o) => withinOf(world, storyId, lies, { id: o.personId, name: world.getPerson(o.personId)?.name ?? "" }))];
}
