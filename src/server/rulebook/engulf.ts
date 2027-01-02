// Playing by the rule book, the Full way: a monster goes over people and takes them in (src/shared/rulebook-engulf.ts,
// docs/rulebook.md R235). It walks there first, with a line for every stretch of it like any walk, and then its action
// is done to whoever it came over (acts.ts), in a line of its own that stays the last: so a saving throw of it can be
// mended, and is made again from where the monster stands by then. "Take it back" takes off both.
// A charge that tramples whoever is in the way, and a leap onto them (src/shared/rulebook-trample.ts, docs/rulebook.md
// R242), are done the same way, and have nobody in the end.

import { ACT_ID, type Act } from "../../shared/rulebook-acts.ts";
import { listed } from "../../shared/rulebook-aura.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import { standOf, waysOf, wayTo, type Board, type Way } from "../../shared/rulebook-board.ts";
import { asideOf, bulk, swathsOf, type Swath } from "../../shared/rulebook-engulf.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { freeNear, overlap, type Square, type Stand } from "../../shared/rulebook-map.ts";
import type { CreatureSize } from "../../shared/rulebook-play.ts";
import { sizesOver } from "../../shared/rulebook-grapple.ts";
import { landsOn, runsOver, windsOver } from "../../shared/rulebook-trample.ts";
import { slowedBy } from "../../shared/rulebook-tell.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow, walkOf, walkWay } from "./board.ts";
import { markTell } from "./fight.ts";
import { standingNow } from "./full.ts";
import { sizedSheet } from "./grapple.ts";
import { sheetOf } from "./light.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, stanceNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

type Person = { id: number; name: string };
type OverAct = Act & { who: Extract<Act["who"], { is: "over" }> };
export const isOver = (act: Act): act is OverAct => act.who.is === "over";

const nameOf = (world: WorldDb, id: number): string => world.getPerson(id)?.name ?? "";
const sizeOf = (world: WorldDb, storyId: number, id: number): CreatureSize => sizedSheet(world, storyId, id).size ?? "medium";

// ---- whom it has, and how much room is left ------------------------------------------------------

/** Whoever it has by this action now. */
export const hasBy = (on: readonly Given[], personId: number, act: Act): number[] => on.filter((g) => g.by === personId && g.source === act.name && g.what === (act.engulfs ? "swallowed" : "swept")).map((g) => g.personId);

/** How much more it can take in. */
export const roomFor = (world: WorldDb, storyId: number, personId: number, act: OverAct, on: readonly Given[] = lastingNow(world, storyId)): number =>
  act.who.most - hasBy(on, personId, act).reduce((n, id) => n + (bulk(sizeOf(world, storyId, id), act.who.most) ?? act.who.most), 0);

/** Why it does not go over somebody, whoever asks. Empty when it can. */
export function overSpares(world: WorldDb, storyId: number, person: Person, act: OverAct, target: Person, on: readonly Given[]): string {
  if (act.who.size) return sizesOver(sizedSheet(world, storyId, target.id), { size: act.who.size }) > 0 ? `${target.name} is too large for ${act.name}.` : "";
  // Whoever is in the space of it already is in it still: "each creature in the elemental's space".
  if (!act.engulfs) return "";
  if (hasBy(on, person.id, act).includes(target.id)) return `${person.name} has ${target.name} inside already.`;
  const much = bulk(sizeOf(world, storyId, target.id), act.who.most);
  if (much === null) return `${target.name} is too large for ${act.name}.`;
  return much > roomFor(world, storyId, person.id, act, on) ? `${person.name} has ${listed(hasBy(on, person.id, act).map((id) => nameOf(world, id)))} inside, and has no room for ${target.name}.` : "";
}

/** Whether somebody who has the air kept from them is the worse for it. `water`: it is water that does. */
export function chokesIn(world: WorldDb, storyId: number, personId: number, by: number, water: boolean): boolean {
  if (keptOff(world, storyId, personId, "exhaustion", by)) return false;
  // classes/warlock/eldritch-invocation-options/gift-of-the-depths: "You can breathe underwater".
  return !water || !(hasFeature(sheetIn(world, storyId, personId).features, "breathes-water") || classStateOf(sheetOf(world, personId))?.picks?.invocations?.includes("gift-of-the-depths"));
}

// ---- the way there ---------------------------------------------------------------------------------

/**
 * Every way it could go over somebody now, or null when the fight is on no map. `from`: a square it would have walked to
 * first, for so many `walked` feet. `at`: a charge is looked for through these places alone.
 */
export function swathsNow(world: WorldDb, storyId: number, person: Person, act: OverAct, from?: Square, { walked = 0, at }: { walked?: number; at?: readonly Square[] } = {}): Swath[] | null {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, person.id, board);
  if (!board || !v) return null;
  const on = lastingNow(world, storyId);
  if (act.who.moves === "leap") return landsOn(board.ground, v, v.cannot ? -1 : v.feet - walked, act.who, from);
  const speed = Math.max(0, vitalsNow(world, storyId, person.id).speed - slowedBy(stanceNow(world, storyId), person.id));
  if (act.who.moves === "through") return runsOver(board.ground, v, v.cannot ? 0 : speed, act.who, { ...(from ? { from } : {}), ...(at ? { at } : {}) });
  return swathsOf(board.ground, v, v.cannot ? 0 : act.who.moves === "own" ? v.feet : speed, act.who, roomFor(world, storyId, person.id, act, on), { ...(from ? { from } : {}), has: act.who.moves === "own" ? hasBy(on, person.id, act) : [] });
}

/** The best of them that catch all of these: with as few friends and as many enemies besides, and the shortest. */
function swathFor(world: WorldDb, storyId: number, person: Person, act: OverAct, named: readonly number[], swaths: readonly Swath[]): Swath | undefined {
  const others = walkOf(world, storyId, person.id)?.others ?? [];
  const friends = (s: Swath): number => s.caught.filter((id) => !named.includes(id) && others.find((o) => o.personId === id)?.ally).length;
  return swaths
    .filter((s) => named.every((id) => s.caught.includes(id)))
    .sort((a, b) => friends(a) - friends(b) || b.caught.length - a.caught.length || a.way.feet - b.way.feet)[0];
}

/** Whom it would catch, aimed at these, or why it catches them from nowhere. */
export function overReaches(world: WorldDb, storyId: number, person: Person, act: OverAct, named: readonly number[], from?: Square): { ids: number[]; way?: Way } | { problem: string } {
  if (named.length === 0) return { problem: `Say whom ${act.name} is to catch.` };
  const on = lastingNow(world, storyId);
  for (const id of named) {
    const why = overSpares(world, storyId, person, act, { id, name: nameOf(world, id) }, on);
    if (why) return { problem: why };
  }
  const swaths = swathsNow(world, storyId, person, act, from);
  if (!swaths) {
    const full = named.reduce((n, id) => n + (bulk(sizeOf(world, storyId, id), act.who.most) ?? 0), 0);
    return act.engulfs && full > roomFor(world, storyId, person.id, act, on) ? { problem: `${person.name} has no room for that many.` } : { ids: [...named] };
  }
  const best = swathFor(world, storyId, person, act, named, swaths) ?? (act.who.moves === "through" ? roundTo(world, storyId, person, act, named, from) : undefined);
  return best ? { ids: best.caught, way: best.way } : { problem: `${person.name} cannot ${act.who.moves === "leap" ? "leap onto" : "get over"} ${listed(named.map((id) => nameOf(world, id)))} from where they stand.` };
}

/** A charge over these that is no straight one: "moves up to its Speed" asks for no line. */
export function roundTo(world: WorldDb, storyId: number, person: Person, act: OverAct, named: readonly number[], from?: Square): Swath | undefined {
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, person.id, board);
  if (!board || !v || v.cannot) return undefined;
  return windsOver(board.ground, v, Math.max(0, vitalsNow(world, storyId, person.id).speed - slowedBy(stanceNow(world, storyId), person.id)), act.who, named, from);
}

/**
 * From where whoever the app plays would do it: the squares its own feet take it to first, where the action has feet of
 * its own, with everybody it could catch from each. The nearest square for every set of people.
 */
export function oversFrom(world: WorldDb, storyId: number, person: Person, act: OverAct): { ids: number[]; walk?: Way }[] {
  const now = swathsNow(world, storyId, person, act);
  if (!now) return [];
  const best = new Map<string, { ids: number[]; feet: number; walk?: Way }>();
  const takes = (swaths: readonly Swath[], walk?: Way): void => {
    for (const s of swaths) {
      const key = [...s.caught].sort((a, b) => a - b).join(",");
      const feet = (walk?.feet ?? 0) + s.way.feet;
      if (!best.has(key) || best.get(key)!.feet > feet) best.set(key, { ids: s.caught, feet, ...(walk ? { walk } : {}) });
    }
  };
  takes(now);
  const board = boardNow(world, storyId);
  const v = walkOf(world, storyId, person.id, board);
  if (act.who.moves !== "own" && board && v && !v.cannot) {
    const ways = waysOf(board.ground, v, v.feet);
    // A charge from somewhere else is straight at one of them: there are too many lines to try every one from everywhere.
    const at = act.who.moves === "through" ? v.others.filter((o) => !o.ally && !o.off) : undefined;
    for (const s of ways.clean.values()) {
      const way = s.taken || s.inside || s.from === null ? null : wayTo(ways, v, s);
      if (way) takes(swathsNow(world, storyId, person, act, s, { walked: s.feet, ...(at ? { at } : {}) }) ?? [], way);
    }
  }
  return [...best.values()].map(({ ids, walk }) => ({ ids, ...(walk ? { walk } : {}) }));
}

// ---- it goes over them -----------------------------------------------------------------------------

/** The walk that belongs to an action which is still to be done: its first line, and the squares it took. */
function wentOver(world: WorldDb, storyId: number, personId: number, act: Act): { first: number; path: Square[] } | undefined {
  const lines = world.listMessages(storyId).filter((m) => m.kind === "dice" && m.data);
  let went: { first: number; path: Square[] } | undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const d = JSON.parse(lines[i]!.data!) as DiceRoll;
    if (d.fight || (d.use?.personId === personId && d.use.action === `${ACT_ID}${act.name}`)) break;
    const moved = d.tell?.moved;
    if (moved?.personId === personId && moved.over === act.name) went = { first: lines[i]!.id, path: [...(moved.path ?? []), ...(went?.path ?? [])] };
  }
  return went;
}

export interface WentOver {
  /** Whoever it came over, in the order it did. */
  ids: number[];
  /** The line its walk begins with. */
  first?: number;
  /** They got no farther than this, and the action is not done. */
  stopped?: DiceRoll;
}

/** It goes over them, or has done so already where its action is made again. Off a map it is over whoever is named. */
export function goesOver(world: WorldDb, storyId: number, person: Person, act: OverAct, named: readonly number[]): WentOver {
  let went = wentOver(world, storyId, person.id, act);
  if (!went) {
    const at = overReaches(world, storyId, person, act, named);
    if ("problem" in at) throw new UserError(at.problem, 409);
    if (!at.way) return { ids: at.ids };
    walkWay(world, storyId, person.id, at.way, { over: act.name, ...(act.who.moves === "leap" ? { leaps: true as const } : act.who.moves !== "own" ? { paid: true as const } : {}), ...(act.who.moves === "through" ? { runs: true as const } : {}) });
    went = wentOver(world, storyId, person.id, act);
  }
  const board = boardNow(world, storyId);
  const me = board?.stands.find((s) => s.personId === person.id);
  const lands = act.who.moves === "own" || act.who.moves === "leap";
  const ids = act.who.moves === "own" ? hasBy(lastingNow(world, storyId), person.id, act) : [];
  // Where it stands for the one, and every square it came to for the other.
  for (const at of me && board ? (lands ? [me] : (went?.path ?? [])) : [])
    for (const s of board!.stands) if (s.personId !== person.id && !ids.includes(s.personId) && overlap({ ...me!, ...at }, s) && !["dead", "gone"].includes(standingNow(world, storyId, s.personId).state)) ids.push(s.personId);
  const up = standingNow(world, storyId, person.id).state === "up";
  const last = world.listMessages(storyId).at(-1);
  return { ids, ...(went ? { first: went.first } : {}), ...((!up || (ids.length === 0 && act.who.moves !== "speed")) && last?.data ? { stopped: JSON.parse(last.data) as DiceRoll } : {}) };
}

/** The walk and the action are one thing that was done: "Take it back" takes off both. */
export function oneWithWalk(world: WorldDb, storyId: number, first: number | undefined): void {
  if (first !== undefined) markTell(world, storyId, first, world.listMessages(storyId).filter((m) => m.id >= first).length);
}

/** Where somebody it does not have stands then. `beside`: no farther than 5 feet from it, or nowhere. Undefined where there is no such place. */
export function asideFor(board: Board, by: number, personId: number, moved: readonly Stand[], beside: boolean): Stand | undefined {
  const over = standOf(board, by);
  const who = board.stands.find((s) => s.personId === personId);
  if (!over || !who) return undefined;
  const others = [...board.stands.filter((s) => s.personId !== by && s.personId !== personId && !moved.some((m) => m.personId === s.personId)), ...moved];
  const at = asideOf(board.ground, over, who, others) ?? (beside ? undefined : freeNear(board.ground, who, who.size, [over, ...others]));
  return at && { personId, x: at.x, y: at.y, size: who.size };
}
