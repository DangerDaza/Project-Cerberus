// A dungeon that is walked on a map: its rooms, what stands in them, and what a walk has come to, with no screen, no
// server and no AI in it (docs/decisions.md Du1).
//
// A dungeon is a plan that never changes. What happened in it is in the story's own lines, one for everything that
// matters (a room found, a door opened, something said), and how the dungeon stands is read from them each time. So
// Undo takes a door's opening back as it takes back anything else, and nothing about a dungeon has to be kept twice.
// Only where everyone stands is kept beside the story, because walking is not part of it.
//
// Squares, and how they are walked, are the battle map's (rulebook-map.ts).

import { heightOf, keyOf, pathTo, reachOf, sameSquare, solidAt, widthOf, type Ground, type Square } from "./rulebook-map.ts";

export interface Box extends Square {
  w: number;
  h: number;
}

/** What something in a dungeon looks like: a name on the sheet of pictures. */
export type ThingLook = "chest" | "tomb" | "pots" | "bones" | "mound" | "statue" | "lectern" | "brazier" | "blood" | "stairs";

export interface DungeonRoom extends Box {
  id: string;
  name: string;
  /** What the party sees as it comes in the first time. It goes into the story as it stands. */
  found: string;
}

export interface DungeonThing extends Square {
  id: string;
  name: string;
  look: ThingLook;
  /** How many squares wide it is. Left out: one. */
  w?: number;
  /** It can be walked over. */
  flat?: true;
  /** The word for what is done with it, and what that shows. Left out: it is only there to be seen. */
  act?: { word: string; tells: string; gives?: string };
}

export interface DungeonDoor extends Square {
  id: string;
  name: string;
  /** What opens it, by the name it is found under. */
  needs?: string;
  /** What is seen of it while it stays shut. */
  shut?: string;
  tells: string;
}

/** What an enemy is drawn as: a sheet of pictures. */
export const BEASTS = ["skeleton", "ghoul", "wight"] as const;
export type Beast = (typeof BEASTS)[number];

/** One enemy of a plan: its stat block in the rule book, what it looks like, and where it waits. */
export interface FoePlan extends Square {
  creature: string;
  look: Beast;
}

/** Who waits in a room (docs/decisions.md Du5). */
export interface DungeonFoes {
  room: string;
  /** What is seen as they come. It goes into the story as it stands, so it says nothing of how many there are. */
  comes: string;
  /** What the fight is about, for its title and for whoever tells it. */
  why: string;
  /** As hard as the book lets a fight be. Left out: one of moderate difficulty. */
  hard?: true;
  /** Who it may be, from the easiest to the hardest. The party meets the hardest it is a match for. */
  groups: FoePlan[][];
}

export interface Dungeon {
  id: string;
  name: string;
  /** One line on it, for whoever decides to go in. */
  about: string;
  wide: number;
  high: number;
  rooms: DungeonRoom[];
  /** The ways between rooms, as floor. */
  ways: (Box & { joins: [string, string]; door?: string })[];
  doors: DungeonDoor[];
  things: DungeonThing[];
  torches: Square[];
  foes: DungeonFoes[];
  /** Where the party begins, and the thing that leads out again. */
  begins: Square;
  out: string;
}

/** What one line of the story did in a dungeon. */
export type DungeonDeed =
  | { do: "enter"; dungeon: string; party: number[]; /** What the player's character and the party are walked as, in that order. */ figures: Figure[] }
  /** A room is told of: the one they come in by a moment later, and every other as they first set foot in it. */
  | { do: "room"; id: string }
  | { do: "open"; id: string }
  | { do: "use"; id: string }
  | { do: "say"; line: number; personId: number }
  /** Enemies met in a room: who they are, and where they and the party stand as the fight begins. `brings`: whom it put into the scene. */
  | { do: "fight"; room: string; foes: { personId: number; look: Beast }[]; stands: (Square & { personId: number })[]; brings: number[] }
  /** `takes`: the enemies that go out of the scene with it. */
  | { do: "leave"; takes?: number[] };

/** How a dungeon stands, as the story's lines leave it. */
export interface DungeonRun {
  dungeon: string;
  /** Who came along, in the order they walk. */
  party: number[];
  figures: Figure[];
  rooms: string[];
  /** Those of the rooms that were told of. */
  told: string[];
  open: string[];
  used: string[];
  has: string[];
  /** Which of the party's ready lines have been said. */
  said: number[];
  /** The rooms a fight has begun in. */
  met: string[];
}

/** Reads the deeds from the oldest to the newest. Null when nobody is in a dungeon. */
export function runOf(deeds: readonly DungeonDeed[], dungeonOf: (id: string) => Dungeon | undefined): DungeonRun | null {
  let run: DungeonRun | null = null;
  for (const d of deeds) {
    if (d.do === "enter") {
      const plan = dungeonOf(d.dungeon);
      const first = plan && roomAt(plan, plan.begins)?.id;
      run = { dungeon: d.dungeon, party: d.party, figures: d.figures, rooms: first ? [first] : [], told: [], open: [], used: [], has: [], said: [], met: [] };
    } else if (d.do === "leave") run = null;
    else if (!run) continue;
    else if (d.do === "room") {
      run.told.push(d.id);
      if (!run.rooms.includes(d.id)) run.rooms.push(d.id);
    } else if (d.do === "open") run.open.push(d.id);
    else if (d.do === "say") run.said.push(d.line);
    else if (d.do === "fight") run.met.push(d.room);
    else {
      run.used.push(d.id);
      const gives = dungeonOf(run.dungeon)?.things.find((t) => t.id === d.id)?.act?.gives;
      if (gives) run.has.push(gives);
    }
  }
  return run;
}

const within = (b: Box, s: Square): boolean => s.x >= b.x && s.x < b.x + b.w && s.y >= b.y && s.y < b.y + b.h;

export const roomAt = (d: Dungeon, s: Square): DungeonRoom | undefined => d.rooms.find((r) => within(r, s));

/** The floor and the walls, as the battle map has them: what is solid in a room is not in it. */
export function wallsOf(d: Dungeon): Ground {
  const floors: Box[] = [...d.rooms, ...d.ways];
  return { name: d.name, rows: Array.from({ length: d.high }, (_, y) => Array.from({ length: d.wide }, (_, x) => (floors.some((f) => within(f, { x, y })) ? "." : "#")).join("")) };
}

/** The squares something stands on. */
export const squaresOfThing = (t: DungeonThing): Square[] => Array.from({ length: t.w ?? 1 }, (_, i) => ({ x: t.x + i, y: t.y }));

/** What can be walked just now: shut doors and whatever stands on the floor are in the way. */
export function groundNow(d: Dungeon, run: Pick<DungeonRun, "open">): Ground {
  const solid = new Set([...d.doors.filter((x) => !run.open.includes(x.id)), ...d.things.filter((t) => !t.flat).flatMap(squaresOfThing)].map(keyOf));
  const walls = wallsOf(d);
  return { ...walls, rows: walls.rows.map((row, y) => [...row].map((c, x) => (solid.has(`${x},${y}`) ? "#" : c)).join("")) };
}

/** What the ground of a fight down there is called by: no ready-made ground has it. */
const FIGHT_GROUND = "dungeon:";
export const isDungeonGround = (g: Pick<Ground, "id"> | undefined): boolean => g?.id?.startsWith(FIGHT_GROUND) ?? false;

/** Things that fill their square to the ceiling. Everything else that is not flat is low: it can be climbed over, and hidden behind. */
const TALL: readonly ThingLook[] = ["statue", "stairs"];

/**
 * The same floor as a fight has it (docs/rulebook.md R131): what is low is in the way and gives cover, a statue fills
 * its square, and what nobody has seen yet is as good as a wall.
 */
export function fightGround(d: Dungeon, run: Pick<DungeonRun, "open" | "rooms">): Ground {
  const seen = (id: string): boolean => run.rooms.includes(id);
  const floors: Box[] = [...d.rooms.filter((r) => seen(r.id)), ...d.ways.filter((w) => w.joins.some(seen) && (!w.door || run.open.includes(w.door)))];
  const on = new Map(d.things.filter((t) => !t.flat).flatMap((t) => squaresOfThing(t).map((s) => [keyOf(s), TALL.includes(t.look) ? "T" : "o"] as const)));
  const rows = Array.from({ length: d.high }, (_, y) => Array.from({ length: d.wide }, (_, x) => (floors.some((f) => within(f, { x, y })) ? (on.get(`${x},${y}`) ?? ".") : "#")).join(""));
  return { id: FIGHT_GROUND + d.id, name: d.name, rows };
}

const ANY = Number.MAX_SAFE_INTEGER;
const walker = (at: Square) => ({ ...at, personId: 0, size: "medium" as const });

/** The way from one square to another, without the one it starts on. Null when there is none. */
export const wayTo = (g: Ground, from: Square, to: Square): Square[] | null => (sameSquare(from, to) ? [] : pathTo(reachOf(g, walker(from), [], ANY), to));

/** Side by side, corners left out: as close as somebody comes to open or read something. */
const beside = (a: Square, b: Square): boolean => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;

/** Something that can be pressed: a door that is shut, or a thing there is something to do with. */
export type Pressed = { kind: "door"; door: DungeonDoor } | { kind: "thing"; thing: DungeonThing };

const squaresOfPressed = (p: Pressed): Square[] => (p.kind === "door" ? [p.door] : squaresOfThing(p.thing));

/** What a press on a square is for. Tall things are pressed on the square above as well, where most of them is drawn. */
export function pressedAt(d: Dungeon, run: Pick<DungeonRun, "open">, s: Square): Pressed | null {
  const door = d.doors.find((x) => !run.open.includes(x.id) && x.x === s.x && (x.y === s.y || x.y === s.y + 1));
  if (door) return { kind: "door", door };
  const on = (t: DungeonThing, up: number): boolean => squaresOfThing(t).some((q) => q.x === s.x && q.y === s.y + up);
  const things = d.things.filter((t) => t.act || t.id === d.out);
  const thing = things.find((t) => on(t, 0)) ?? things.find((t) => (t.look === "statue" || t.look === "stairs") && on(t, 1));
  return thing ? { kind: "thing", thing } : null;
}

/** What somebody on this square can reach, the nearest thing first. */
export function inReach(d: Dungeon, run: Pick<DungeonRun, "open">, at: Square): Pressed | null {
  const all: Pressed[] = [
    ...d.doors.filter((x) => !run.open.includes(x.id)).map((door) => ({ kind: "door" as const, door })),
    ...d.things.filter((t) => t.act || t.id === d.out).map((thing) => ({ kind: "thing" as const, thing })),
  ];
  return all.find((p) => reaches(p, at)) ?? null;
}

export const reaches = (p: Pressed, at: Square): boolean => squaresOfPressed(p).some((s) => beside(s, at) || sameSquare(s, at));

/** The shortest way to where something can be reached from. Empty when it is in reach already, null when there is no way. */
export function wayToReach(g: Ground, from: Square, p: Pressed): Square[] | null {
  if (reaches(p, from)) return [];
  const reach = reachOf(g, walker(from), [], ANY);
  const ends = [...reach.values()].filter((s) => reaches(p, s)).sort((a, b) => a.feet - b.feet);
  return ends[0] ? pathTo(reach, ends[0]) : null;
}

/** The word on the button for it. */
export const wordFor = (d: Dungeon, p: Pressed): string => (p.kind === "door" ? "Open" : p.thing.id === d.out ? "Leave" : p.thing.act!.word);
export const nameFor = (p: Pressed): string => (p.kind === "door" ? p.door.name : p.thing.name);

/** Where the rest of the party stands when somebody is put down on a square: the free squares nearest to it. */
export function placesBeside(g: Ground, at: Square, count: number): Square[] {
  return [...reachOf(g, walker(at), [], ANY).values()]
    .filter((s) => !sameSquare(s, at))
    .sort((a, b) => a.feet - b.feet)
    .slice(0, count)
    .map(({ x, y }) => ({ x, y }));
}

/** How many squares apart two are, corners counted as one. */
const apart = (a: Square, b: Square): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * Where a party stands as it meets somebody: whoever leads where they came in, and the rest as near to them as can be,
 * in the same room rather than in the way behind, and nobody right beside an enemy.
 */
export function partyPlaces(d: Dungeon, g: Ground, at: Square, count: number, foes: readonly Square[]): Square[] {
  const room = roomAt(d, at);
  const free = [...reachOf(g, walker(at), [], 40).values()].filter((s) => !sameSquare(s, at) && !foes.some((f) => sameSquare(f, s)));
  const cost = (s: Square & { feet: number }): number => s.feet + (roomAt(d, s)?.id === room?.id ? 0 : 20) + (foes.some((f) => apart(f, s) <= 2) ? 60 : 0) + (d.things.some((t) => !t.flat && squaresOfThing(t).some((q) => sameSquare(q, s))) ? 40 : 0);
  return free.sort((a, b) => cost(a) - cost(b)).slice(0, count).map(({ x, y }) => ({ x, y }));
}

/** The nearest square that can be walked on, for somebody a fight left on a heap of bones. */
export function walkableNear(d: Dungeon, run: Pick<DungeonRun, "open">, at: Square): Square {
  const g = groundNow(d, run);
  const all = [...reachOf(g, walker(d.begins), [], ANY).values()].sort((a, b) => apart(a, at) - apart(b, at) || a.feet - b.feet);
  return all[0] ? { x: all[0].x, y: all[0].y } : d.begins;
}

/** Everything wrong with a plan, in words. Empty when it can be played from end to end. */
export function faultsOf(d: Dungeon): string[] {
  const out: string[] = [];
  const g = wallsOf(d);
  const open = groundNow(d, { open: d.doors.map((x) => x.id) });
  if (heightOf(g) !== d.high || widthOf(g) !== d.wide) out.push("its size is wrong");
  if (solidAt(open, d.begins)) out.push("the party begins in something solid");
  if (!d.things.some((t) => t.id === d.out)) out.push("there is no way out");
  for (const f of d.foes) {
    if (!d.rooms.some((r) => r.id === f.room)) out.push(`enemies wait in ${f.room}, which is no room`);
    for (const group of f.groups) {
      if (new Set(group.map(keyOf)).size !== group.length) out.push(`two enemies share a square in ${f.room}`);
      for (const x of group) if (solidAt(groundNow(d, { open: [] }), x) || roomAt(d, x)?.id !== f.room) out.push(`an enemy of ${f.room} stands where nobody can`);
    }
  }
  const ids = [...d.rooms, ...d.doors, ...d.things].map((x) => x.id);
  if (new Set(ids).size !== ids.length) out.push("two parts share an id");
  for (const t of d.things) if (t.look !== "stairs" && !squaresOfThing(t).every((s) => roomAt(d, s))) out.push(`${t.name} is not in a room`);
  for (const x of d.doors) if (!d.ways.some((w) => within(w, x) && w.door === x.id)) out.push(`${x.name} is in no way between rooms`);
  // Walked as a party would: whatever can be reached is done, until nothing new comes of it.
  const run = { open: [] as string[], has: new Set<string>(), used: new Set<string>() };
  const rooms = new Set<string>();
  for (let more = true; more; ) {
    more = false;
    const now = groundNow(d, run);
    const reach = [...reachOf(now, walker(d.begins), [], ANY).values()];
    for (const s of reach) rooms.add(roomAt(d, s)?.id ?? "");
    for (const t of d.things) {
      if (!t.act || run.used.has(t.id) || !reach.some((s) => reaches({ kind: "thing", thing: t }, s))) continue;
      run.used.add(t.id);
      if (t.act.gives) run.has.add(t.act.gives);
      more = true;
    }
    for (const x of d.doors) {
      if (run.open.includes(x.id) || (x.needs && !run.has.has(x.needs)) || !reach.some((s) => reaches({ kind: "door", door: x }, s))) continue;
      run.open.push(x.id);
      more = true;
    }
  }
  for (const r of d.rooms) if (!rooms.has(r.id)) out.push(`nobody can get to ${r.name}`);
  for (const t of d.things) if (t.act && !run.used.has(t.id)) out.push(`nobody can reach ${t.name}`);
  return out;
}

// ---- what the screen is given ------------------------------------------------------------------------------------

/** The pictures a person can be walked as. */
export const FIGURES = ["fighter", "paladin", "rogue", "ranger", "cleric", "druid", "warlock", "tiefling"] as const;
export type Figure = (typeof FIGURES)[number];

export interface Walks {
  personId: number;
  name: string;
  figure: Figure;
  /** They are at 0 Hit Points, and walk nowhere by themselves. */
  down?: true;
}

/** Somebody on the map who walks nowhere, out of a fight: an enemy that waits, or anyone who lies where they fell. */
export interface FoeSeen extends Square {
  personId: number;
  name: string;
  look: Beast | Figure;
  down: boolean;
}

export interface DungeonView {
  /** Every dungeon there is to go into, where nobody is in one. */
  ready: { id: string; name: string; about: string }[];
  /** Who could come along: everyone in the scene but the player's own character. */
  could: Walks[];
  now: (DungeonRun & { at: Square; walks: Walks[]; foes: FoeSeen[]; /** What everyone of the party and every enemy met so far looks like, for the map of a fight: whoever leads the party first. */ looks: { personId: number; look: Figure | Beast }[] }) | null;
}

/** How many can come along with the player's own character. */
export const PARTY_MOST = 3;

/** What the screen asks for on a dungeon's map. */
export type DungeonRequest = { do: "enter"; dungeon: string; party: number[] } | { do: "move"; to: Square } | { do: "use"; id: string } | { do: "leave" };
