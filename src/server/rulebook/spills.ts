// Ball Bearings, Caltrops and a Hunting Trap laid on the map of a fight (src/shared/rulebook-spills.ts, docs/rulebook.md
// R238): where each may lie, and what the line of laying one keeps.
//
// From then on they are an area like a spell's that stays (zones.ts): the squares say who comes into it, and the area
// asks its saving throw of them (area.ts).

import { heightOf, passesOver } from "../../shared/rulebook-aloft.ts";
import { standOf, type Board } from "../../shared/rulebook-board.ts";
import type { Carrying } from "../../shared/rulebook-carried.ts";
import { givenFrom } from "../../shared/rulebook-leaves.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { feetApart, type AreaAt, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { LAID, OIL_FIRE, OIL_SPILL, fireLeaves, spillLeaves, spillName, spillOf, type Spill } from "../../shared/rulebook-spills.ts";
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

/** The oil that lies on the map and does not burn yet. */
const unlit = (on: readonly Given[]): Given[] => on.filter((g) => g.what === "lays" && g.at !== undefined && spillOf(g.source)?.name === OIL_SPILL);

/** What of it somebody could set light to from where they stand, the nearest to an enemy first. Nothing where none lies there at all. */
export function oilsNow(world: WorldDb, storyId: number, person: Who): NonNullable<Carrying["oils"]>["near"] | undefined {
  const all = unlit(lastingNow(world, storyId));
  if (all.length === 0) return undefined;
  const g = ground(world, storyId, person);
  if ("why" in g || heightOf(lastingNow(world, storyId), person.id) > 5) return [];
  const off = (o: Given): number => Math.min(99, ...g.foes.map((f) => Math.hypot(f.x + 0.5 - o.at!.from.x, f.y + 0.5 - o.at!.from.y)));
  return all
    .filter((o) => [...squaresIn(g.board.ground, o.at!)].some((k) => feetApart(g.me, { x: Number(k.split(",")[0]), y: Number(k.split(",")[1]), size: "medium" }) <= 5))
    .sort((a, b) => off(a) - off(b))
    .map((o) => ({ by: o.by, source: o.source }));
}

/** The oil that lies on any of these squares and does not burn yet: what a spell of fire that goes off over them sets alight. */
export const oilUnder = (world: WorldDb, storyId: number, board: Board, squares: ReadonlySet<string>): { by: number; source: string }[] =>
  unlit(lastingNow(world, storyId)).flatMap((o) => ([...squaresIn(board.ground, o.at!)].some((k) => squares.has(k)) ? [{ by: o.by, source: o.source }] : []));

/**
 * What the line that sets oil alight leaves and ends: it is another area from here, under whoever lit it, whose turn two
 * rounds on is its last. "If lit, the oil burns until the end of the turn 2 rounds from when the oil was lit".
 */
export function alight(world: WorldDb, storyId: number, by: Who, oils: readonly { by: number; source: string }[]): { gives: Given[]; lifts: Lift[] } {
  const on = lastingNow(world, storyId);
  const board = boardNow(world, storyId);
  const gives: Given[] = [];
  const lifts: Lift[] = [];
  // Each fire has a name of its own, whoever lit it: "only once per turn" is said of one patch of it.
  const burning = on.flatMap((x) => (x.what === "lays" ? [x.source] : []));
  for (const o of oils) {
    const lay = unlit(on).find((g) => g.by === o.by && g.source === o.source);
    if (!lay || !board) continue;
    for (const g of on) if ((g.what === "lays" || g.what === "within") && g.by === lay.by && g.source === lay.source) lifts.push({ personId: g.personId, what: g.what, by: g.by, source: g.source });
    const source = spillName(OIL_FIRE, burning);
    burning.push(source);
    const lies: Given = { ...givenFrom([fireLeaves()], { personId: by.id, who: by.name, speed: 0 }, by.id, source)[0]!, at: lay.at! };
    const squares = squaresIn(board.ground, lay.at!);
    const stands = board.stands.filter((s) => isIn(squares, s) && standingIn(world, storyId, s.personId).standing.state !== "dead" && !outside(on, s.personId) && !passesOver(on, source, s.personId));
    gives.push(lies, ...stands.flatMap((s) => withinOf(world, storyId, lies, { id: s.personId, name: world.getPerson(s.personId)?.name ?? "" })));
  }
  return { gives, lifts };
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
  for (const s of LAID) {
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
  const s = LAID.find((x) => x.name === name)!;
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
