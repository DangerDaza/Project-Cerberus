// An octopus lets its ink out under water, and is off behind it (docs/rulebook.md R287).
//
// monsters-a-z/giant-octopus: "The octopus takes damage while underwater." monsters-a-z/octopus: "A creature ends its
// turn within 5 feet of the octopus while underwater." An enemy's comes by itself at either. On the player's side the
// first is offered as any Reaction to a blow is (answer.ts), and the second is pressed among its features right after
// the turn it answers.

import { ACT_ID } from "../../shared/rulebook-acts.ts";
import { standOf, wayTo, waysOf, type Board, type Way } from "../../shared/rulebook-board.ts";
import type { ActionView } from "../../shared/rulebook-classes.ts";
import type { Fighter } from "../../shared/rulebook-fight.ts";
import { heldBy, holding } from "../../shared/rulebook-grapple.ts";
import { INK, INK_DRY, INK_GOES, INK_STAYS, inkSays, inkWaits } from "../../shared/rulebook-ink.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { fightAfter } from "../../shared/rulebook-legends.ts";
import { feetApart, wideOf, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { retortsOf, type Retort } from "../../shared/rulebook-retorts.ts";
import { sunkAt } from "../../shared/rulebook-water.ts";
import { areaAt, isIn, squaresIn } from "../../shared/rulebook-zone.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow, walkOf, walksOn } from "./board.ts";
import { apart } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { standingNow } from "./full.ts";
import { getSetting } from "./light.ts";
import { able } from "./ready.ts";
import { retortNow, useRetort } from "./retorts.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow, turnLeftNow } from "./stance.ts";
import { eventsOf } from "./traits.ts";
import { vitalsNow } from "./used.ts";
import { isSunk } from "./water.ts";
import { withinOf } from "./zones.ts";

type Person = { id: number; name: string };
type Inks = Retort & { does: Extract<Retort["does"], { is: "inks" }> };

const inkOf = (world: WorldDb, storyId: number, personId: number): Inks | undefined => retortsOf(sheetIn(world, storyId, personId)).find((r): r is Inks => r.does.is === "inks");

/** Everybody somebody fights who is on their feet, and not in their grip or the other way round: where the two go, they go together. */
function foesOn(world: WorldDb, storyId: number, board: Board, personId: number, on: readonly Given[]): Stand[] {
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const side = fighters.find((f) => f.personId === personId)?.side;
  const tied = new Set([...holding(on, personId).map((g) => g.personId), ...heldBy(on, personId).map((g) => g.by)]);
  return fighters.filter((f) => f.side !== side && !tied.has(f.personId) && standingNow(world, storyId, f.personId).state === "up").flatMap((f) => standOf(board, f.personId) ?? []);
}

/** The way through the water that ends farthest from everybody they fight, with their Swim Speed and no step of it on land. Null where they are best off where they are. */
export function swimsClear(world: WorldDb, storyId: number, personId: number): Way | null {
  const on = lastingNow(world, storyId);
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, personId, board);
  const { swim, speed } = vitalsNow(world, storyId, personId);
  const feet = swim ?? 0;
  if (!board || !v || feet <= 0 || speed <= 0) return null;
  const foes = foesOn(world, storyId, board, personId, on);
  const off = (at: Square): number => Math.min(Number.POSITIVE_INFINITY, ...foes.map((f) => feetApart({ ...v.walker, x: at.x, y: at.y }, f)));
  const wet = (at: Square): boolean => sunkAt(board.ground, { ...v.walker, x: at.x, y: at.y });
  const ways = waysOf(board.ground, v, feet);
  const ends = [...ways.any.values()].filter((s) => !s.taken && !s.inside && wet(s) && off(s) > off(v.walker)).sort((a, b) => off(b) - off(a) || a.feet - b.feet);
  for (const end of ends) {
    const way = wayTo(ways, v, end);
    if (way && way.path.every(wet)) return way;
  }
  return null;
}

/** The ink on the map, and on whoever is in it: a Cube as it lies about their own space. */
function spreads(world: WorldDb, storyId: number, person: Person, cube: number): Given[] {
  const board = boardNow(world, storyId);
  const me = board && standOf(board, person.id);
  if (!board || !me) return [];
  const half = wideOf(me.size) / 2;
  const at = areaAt({ shape: "square", feet: cube }, me, { x: me.x + half, y: me.y + half });
  const lies: Given = { what: "lays", personId: person.id, who: person.name, by: person.id, source: INK, until: "minute", out: cube / 2, flat: true, at };
  const squares = squaresIn(board.ground, at);
  const there = board.stands.filter((s) => isIn(squares, s) && isSunk(world, storyId, s.personId) && standingNow(world, storyId, s.personId).state !== "dead");
  return [lies, ...there.flatMap((s) => withinOf(world, storyId, lies, { id: s.personId, name: world.getPerson(s.personId)?.name ?? "" }))];
}

/**
 * They let it out, and are off behind it where that is asked for. The ink comes first, so that whoever is beside them
 * sees nobody leave: "You can make an Opportunity Attack when a creature that you can see leaves your reach".
 */
export function inks(world: WorldDb, storyId: number, person: Person, does: Inks["does"], goes: boolean, write: (says: string, more: Partial<DiceRoll>) => DiceRoll): DiceRoll {
  if (!isSunk(world, storyId, person.id)) throw new UserError(INK_DRY, 409);
  const off = goes && swimsClear(world, storyId, person.id) !== null;
  const roll = write(inkSays(person.name, off), { gives: spreads(world, storyId, person, does.cube) });
  const first = world.pendingEvents(storyId).at(-1)!.id;
  // The way is looked for again: whoever cannot see them now strikes at nobody.
  const way = off ? swimsClear(world, storyId, person.id) : null;
  if (way) apart(() => walksOn(world, storyId, person.id, way));
  markTell(world, storyId, first, world.pendingEvents(storyId).filter((m) => m.id >= first).length);
  return roll;
}

/** Whose turn ended last, while nothing has been done in the one after it yet. */
function justDone(world: WorldDb, storyId: number): number | undefined {
  let done: number | undefined;
  let state = null as ReturnType<typeof fightNow>;
  for (const l of linesNow(world, storyId)) {
    const was = state;
    state = fightAfter(state, l);
    if (l.fight?.type === "start") done = undefined;
    else if (l.fight?.type === "turn") done = was?.turn;
    else if (l.attack || l.cast || l.use || l.spends) done = undefined;
  }
  return done;
}

/** Why somebody cannot let it out now for who has just ended a turn beside them, or nothing. */
export function inkWhy(world: WorldDb, storyId: number, person: Person, near: number): string {
  if (!isSunk(world, storyId, person.id)) return INK_DRY;
  const done = justDone(world, storyId);
  const board = boardNow(world, storyId);
  const [me, at] = [board && standOf(board, person.id), done !== undefined && done !== person.id && board && standOf(board, done)];
  return me && at && feetApart(me, at) <= near ? "" : inkWaits(near);
}

/** What its button asks. */
export const inkAsks = (): ActionView["asks"] => [{ kind: "choice", label: "Once it is out", options: [INK_GOES, INK_STAYS].map((x) => ({ id: x, name: x })) }];

/** Whether they can take it at all now: they are on their feet under water, with a Reaction and this one left. */
const ready = (world: WorldDb, storyId: number, f: Fighter, ink: Inks): boolean =>
  isSunk(world, storyId, f.personId) && able(world, storyId, f.personId) && turnLeftNow(world, storyId, f.personId)?.left.reaction === true && retortNow(world, storyId, { id: f.personId, name: f.name }, ink.name) !== undefined;

function lets(world: WorldDb, storyId: number, f: Fighter, ink: Inks): boolean {
  try {
    useRetort(world, storyId, { personId: f.personId, action: `${ACT_ID}${ink.name}`, choice: INK_GOES }, { writing: false, answering: true });
    return true;
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    return false;
  }
}

/** Every enemy the app lets use it, that has one of this kind. */
const foesWith = (world: WorldDb, storyId: number, near: boolean): { f: Fighter; ink: Inks }[] =>
  getSetting(world).foesPlain ? [] : (fightNow(world, storyId)?.fighters ?? []).flatMap((f) => ((ink) => (f.side === "against" && ink && (ink.does.near !== undefined) === near ? [{ f, ink }] : []))(inkOf(world, storyId, f.personId)));

/** Whether a line did them harm. */
const hurtBy = (l: DiceRoll, personId: number): boolean => eventsOf(l).some((e) => e.type === "damage" && e.personId === personId && e.taken > 0);

/**
 * Every enemy that was hurt under water, whatever did it, lets its ink out. Called once a line is written and nothing can
 * change it any more (dice.ts), and one thing with that line: it is taken back with it.
 */
export function settleInks(world: WorldDb, storyId: number): void {
  for (const { f, ink } of foesWith(world, storyId, false)) {
    const lines = linesNow(world, storyId);
    if (!lines.slice(lines.findLastIndex((l) => l.fight) + 1).some((l) => hurtBy(l, f.personId)) || !ready(world, storyId, f, ink)) continue;
    apart(() => {
      if (!lets(world, storyId, f, ink)) return;
      const pending = world.pendingEvents(storyId).map((m) => ({ id: m.id, roll: m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null }));
      const from = pending.findLastIndex((m) => m.roll !== null && hurtBy(m.roll, f.personId));
      if (from < 0) return;
      const roll = pending[from]!.roll!;
      const by = roll.attack?.personId ?? roll.cast?.personId ?? roll.use?.personId;
      markTell(world, storyId, pending[from]!.id, pending.length - from, fightNow(world, storyId)?.fighters.find((x) => x.personId === by)?.side === "with");
    });
  }
}

/** Somebody's turn is over: an enemy they stayed beside that has one for that lets it out. */
export function inksAtTurnEnd(world: WorldDb, storyId: number, turn: number): void {
  for (const { f, ink } of foesWith(world, storyId, true)) {
    const board = boardNow(world, storyId);
    const side = fightNow(world, storyId)?.fighters.find((x) => x.personId === turn)?.side;
    const [me, at] = [board && standOf(board, f.personId), board && standOf(board, turn)];
    if (side === f.side || !me || !at || feetApart(me, at) > ink.does.near! || standingNow(world, storyId, turn).state !== "up" || !ready(world, storyId, f, ink)) continue;
    apart(() => lets(world, storyId, f, ink));
  }
}
