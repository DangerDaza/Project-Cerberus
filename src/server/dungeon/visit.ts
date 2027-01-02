// A visit to a dungeon as the story's lines have it: who is down there, where they stand, which enemies were met and
// how that came out, and the ground a fight of theirs is on (docs/decisions.md Du1 and Du5).
//
// It reads and writes nothing else. A fight's map asks it for the ground (rulebook/board.ts), and the dungeon's own
// moves are in dungeon.ts.

import { fightGround, groundNow, isDungeonGround, partyPlaces, roomAt, runOf, squaresOfBeast, walkableNear, wayTo, type Beast, type Dungeon, type DungeonDeed, type DungeonFoes, type DungeonRun, type FoeSeen } from "../../shared/dungeon.ts";
import { boardReader, standOf, type Board } from "../../shared/rulebook-board.ts";
import type { Outcome } from "../../shared/rulebook-fight.ts";
import { canAct } from "../../shared/rulebook-full.ts";
import type { ReadyGround } from "../../shared/rulebook-grounds.ts";
import { solidAt, type Ground, type Square } from "../../shared/rulebook-map.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type MessageRow, type WorldDb } from "../db/worlddb.ts";
import { standingIn } from "../rulebook/full.ts";
import { planOf } from "./places.ts";

type FightDeed = Extract<DungeonDeed, { do: "fight" }>;

/** One fight of a visit. */
export interface Fought {
  /** The line it began with. */
  from: number;
  /** The enemies of the dungeon it was with. Null for one that began another way: the dungeon had no part in who came. */
  deed: FightDeed | null;
  over: boolean;
  outcome?: Outcome;
  /** How everyone stood in it at the last. Null for one on no map of the dungeon's. */
  board: Board | null;
}

export interface Visit {
  run: DungeonRun;
  d: Dungeon;
  /** The line the party went in with. */
  entered: number;
  /** They were down there before in this story. */
  again: boolean;
  /** Every fight in this dungeon, those of earlier visits too: whoever fell lies there still, and whoever waits, waits. */
  fights: Fought[];
  /** Enemies that were met, and whose fight has not begun: its beginning was taken back. */
  waits: FightDeed | null;
}

export const deedOf = (m: MessageRow): DungeonDeed | null => (m.kind === "dungeon" ? parseJson<DungeonDeed>(m.data) : null);

/** The visit that is on in these lines of a story. Null when nobody is in a dungeon. */
export function visitOf(world: WorldDb, messages: readonly MessageRow[]): Visit | null {
  const deeds: DungeonDeed[] = [];
  let entered = 0;
  let fights: Fought[] = [];
  const been = new Map<string, Fought[]>();
  let again = false;
  let waits: FightDeed | null = null;
  let now: Fought | null = null;
  const reader = boardReader();
  const ends = (outcome?: Outcome): void => {
    if (now) [now.over, now.outcome] = [true, outcome];
    now = null;
  };
  for (const m of messages) {
    const deed = deedOf(m);
    if (deed) {
      deeds.push(deed);
      if (deed.do === "enter") {
        again = been.has(deed.dungeon);
        fights = been.get(deed.dungeon) ?? [];
        been.set(deed.dungeon, fights);
        [entered, waits] = [m.id, null];
      }
      if (deed.do === "fight") waits = deed;
    }
    if (m.kind === "scene") ends();
    if (m.kind !== "dice" || entered === 0) continue;
    const line = parseJson<DiceRoll>(m.data);
    if (!line) continue;
    if (line.fight?.type === "end") ends(line.fight.outcome);
    reader.take(line);
    if (line.fight?.type === "start") {
      now = { from: m.id, deed: waits, over: false, board: null };
      fights.push(now);
      waits = null;
    }
    const board = reader.now();
    // The reader goes on with the same board: what it has now is kept as it is now.
    if (now) now.board = board && isDungeonGround(board.ground) ? { ...board, stands: [...board.stands] } : null;
    if (line.fight?.type === "leave" && line.fight.over) ends();
  }
  const run = runOf(deeds, (id) => planOf(world, id));
  const d = run && planOf(world, run.dungeon);
  return run && d ? { run, d, entered, again, fights, waits } : null;
}

// ---- where the party stands ----------------------------------------------------------------------------------------

const atKey = (storyId: number): string => `dungeon.at.${storyId}`;

interface KeptAt extends Square {
  /** The line of the story the party went in with. What was kept for another visit counts for nothing. */
  entered: number;
  /** Squares walked since somebody last said something. */
  quiet: number;
  /** The last fight they had been in by then, by the line it began with. */
  fought?: number;
}

/** What was kept for this visit, and nothing of another. */
export const keptOf = <T extends { entered: number }>(world: WorldDb, key: string, entered: number): T | null => {
  const kept = parseJson<T>(world.getMeta(key) || null);
  return kept?.entered === entered ? kept : null;
};

const ran = (f: Fought): boolean => f.outcome === "fled" || f.outcome === "lost";

/** The last fight of this visit that is over. */
const lastHere = (v: Pick<Visit, "entered" | "fights">): Fought | undefined => v.fights.findLast((f) => f.over && f.from > v.entered);

/**
 * Where the party stands: where a fight left whoever leads it, or where they walked since. Whoever fled or was beaten
 * is back at the stairs, and so is a party whose place can no longer be: a door's opening was taken back.
 */
export function standsAt(world: WorldDb, storyId: number, v: Visit): { at: Square; quiet: number } {
  const own = world.getStory(storyId)?.player_id ?? 0;
  const last = lastHere(v);
  const kept = keptOf<KeptAt>(world, atKey(storyId), v.entered);
  if (last && kept?.fought !== last.from) {
    const at = last.board && standOf(last.board, own);
    if (ran(last)) return { at: v.d.begins, quiet: 0 };
    if (at) return { at: walkableNear(v.d, v.run, at), quiet: 0 };
  }
  const ground = groundNow(v.d, v.run);
  const ok = kept && !solidAt(ground, kept) && wayTo(ground, v.d.begins, kept) !== null;
  return ok ? { at: { x: kept.x, y: kept.y }, quiet: kept.quiet } : { at: v.d.begins, quiet: 0 };
}

export function keepAt(world: WorldDb, storyId: number, v: Pick<Visit, "entered" | "fights">, at: Square, quiet: number): void {
  const fought = lastHere(v)?.from;
  world.setMeta(atKey(storyId), JSON.stringify({ entered: v.entered, x: at.x, y: at.y, quiet, ...(fought === undefined ? {} : { fought }) } satisfies KeptAt));
}

// ---- the enemies -----------------------------------------------------------------------------------------------------

/** Whether somebody still stands on their feet, as the story has them. */
export const isUp = (world: WorldDb, storyId: number, personId: number): boolean => world.getPerson(personId) !== undefined && canAct(standingIn(world, storyId, personId).standing);

/** How it last came out with the enemies of a room, or nothing when nobody has fought them. */
const lastWith = (v: Visit, room: string): Fought | undefined => v.fights.findLast((f) => f.deed?.room === room);

/** The enemies that wait in a room still: nobody has met them, or the party ran from them and some of them stand. */
export function foesIn(world: WorldDb, storyId: number, v: Visit, room: string | undefined): DungeonFoes | null {
  const foes = v.d.foes.find((f) => f.room === room);
  if (!foes) return null;
  const last = lastWith(v, foes.room);
  if (!last) return foes;
  return last.over && ran(last) && last.deed!.foes.some((f) => isUp(world, storyId, f.personId)) ? foes : null;
}

/** What every enemy met so far looks like. */
export const looksOf = (v: Visit): { personId: number; look: Beast }[] => [...new Map(v.fights.flatMap((f) => f.deed?.foes ?? []).map((x) => [x.personId, x])).values()];

/** Everyone met so far, as the map shows them: who still waits, where they wait, and who lies where they fell. */
export function foesSeen(world: WorldDb, storyId: number, v: Visit): FoeSeen[] {
  const rooms = [...new Set(v.fights.flatMap((f) => (f.deed && f.over ? [f.deed.room] : [])))];
  return rooms.flatMap((room) => {
    const last = lastWith(v, room)!;
    if (!last.over) return [];
    const all = new Map(v.fights.filter((f) => f.deed?.room === room).flatMap((f) => f.deed!.foes.map((x) => [x.personId, { ...x, place: f.deed!.stands.find((s) => s.personId === x.personId)!, fell: f.board && standOf(f.board, x.personId) }] as const)));
    return [...all.values()].flatMap((x): FoeSeen[] => {
      const name = world.getPerson(x.personId)?.name;
      const up = isUp(world, storyId, x.personId);
      // Whoever stands and waits for nobody any more has gone: they were talked round, or ran themselves.
      if (!name || (up && !ran(last))) return [];
      const at = up ? x.place : (x.fell ?? x.place);
      return [{ personId: x.personId, name, look: x.look, down: !up, x: at.x, y: at.y }];
    });
  });
}

/** Whoever of the party died down here: they lie where the fight left them. */
export function deadOf(world: WorldDb, storyId: number, v: Visit): FoeSeen[] {
  return v.run.party.flatMap((personId, i): FoeSeen[] => {
    const name = world.getPerson(personId)?.name;
    if (!name || standingIn(world, storyId, personId).standing.state !== "dead") return [];
    const at = v.fights.flatMap((f) => (f.over && f.board ? (standOf(f.board, personId) ?? []) : [])).at(-1);
    return at ? [{ personId, name, look: v.run.figures[i + 1] ?? "fighter", down: true, x: at.x, y: at.y }] : [];
  });
}

// ---- the ground of a fight -------------------------------------------------------------------------------------------

/** The ground a fight is on that begins now, and where those of it stand whose places are known. Null outside a dungeon. */
export function groundHere(world: WorldDb, storyId: number): { ground: ReadyGround; stands: ReadonlyMap<number, Square> } | null {
  const v = visitOf(world, world.listMessages(storyId));
  if (!v) return null;
  const ground = fightGround(v.d, v.run);
  const own = world.getStory(storyId)!.player_id;
  const met = v.waits ?? v.fights.findLast((f) => !f.over)?.deed;
  const at = met?.stands.find((s) => s.personId === own) ?? standsAt(world, storyId, v).at;
  const stands = new Map<number, Square>(met ? met.stands.map((s) => [s.personId, { x: s.x, y: s.y }]) : partyOn(v.d, ground, at, [own, ...v.run.party], []));
  const foe = met?.foes[0] && stands.get(met.foes[0].personId);
  // The torches hang on the wall over a room: their light falls from the square under them.
  const fires = v.d.torches.map((t) => ({ x: t.x, y: t.y + 1 }));
  return { ground: { ...ground, id: ground.id!, says: v.d.about, words: /(?!)/, fires, begins: { with: at, against: foe ?? farIn(v.d, ground, at) } }, stands };
}

/** The player's character where they stand, and the others of the party about them. */
export function partyOn(d: Dungeon, ground: Ground, at: Square, party: readonly number[], foes: readonly (Square & { look?: string })[]): [number, Square][] {
  const places = [at, ...partyPlaces(d, ground, at, party.length - 1, foes.flatMap((f) => squaresOfBeast({ ...f, look: f.look ?? "" })))];
  return party.flatMap((id, i) => (places[i] ? [[id, places[i]] as [number, Square]] : []));
}

/** The free square of the same room that is farthest off: about where somebody comes from that the dungeon knows nothing of. */
function farIn(d: Dungeon, ground: Ground, at: Square): Square {
  const room = roomAt(d, at);
  const box = room ?? { x: at.x - 4, y: at.y - 4, w: 9, h: 9 };
  const all = Array.from({ length: box.w * box.h }, (_, i) => ({ x: box.x + (i % box.w), y: box.y + Math.floor(i / box.w) })).filter((s) => !solidAt(ground, s));
  const far = (s: Square): number => Math.hypot(s.x - at.x, s.y - at.y);
  return all.sort((a, b) => far(b) - far(a))[0] ?? at;
}

/** Whether the story's party is down in a dungeon. */
export const inDungeon = (world: WorldDb, storyId: number): boolean => visitOf(world, world.listMessages(storyId)) !== null;
