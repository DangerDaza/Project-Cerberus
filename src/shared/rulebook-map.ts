// A fight on squares: distance, walking, cover and the shapes of spells, with no screen, no server and no story in it
// (docs/rulebook.md R130).
//
// playing-the-game/combat/the-order-of-combat/your-turn, "Playing on a Grid": "Each square represents 5 feet." "It
// costs 1 square of movement to enter an unoccupied square that's adjacent to your space (orthogonally or diagonally
// adjacent). A square of Difficult Terrain costs 2 squares to enter." "Diagonal movement can't cross the corner of a
// wall, a large tree, or another terrain feature that fills its space." "To determine the range on a grid between two
// things [...] count squares from a square adjacent to one of them and stop counting in the space of the other one."
//
// Everything here is asked with plain squares and answers with plain squares. Where people stand in a fight is read
// from the story's lines (rulebook-board.ts), and nothing of it is kept here.

import type { Cover } from "./rulebook-attack.ts";
import type { Lighting } from "./rulebook-lit.ts";
import { CREATURE_SIZES, type CreatureSize } from "./rulebook-play.ts";

export const SQUARE_FEET = 5;

/** One square: how many from the left, and how many from the top, both from 0. */
export interface Square {
  x: number;
  y: number;
}

/**
 * What a square of the ground is, as one letter.
 * "." open; "#" a wall and "T" a large tree, which fill their space; "o" something low, a table, a cart or a boulder:
 * "Furniture that is sized for creatures of your size or larger" is Difficult Terrain, and it gives cover; "~" rubble,
 * undergrowth or mud, Difficult Terrain and no cover. The letter w is shallow water, which is as hard to walk in; in a
 * fight begun before water had a letter of its own it is drawn as rubble is. The letter D is water over everybody's
 * head, in which they swim (docs/rulebook.md R284), and a small d the same with something in it that is Difficult Terrain.
 */
export type Terrain = "." | "#" | "T" | "o" | "~" | "w" | "D" | "d";

/** A ground to fight on, row by row from the top. Every row is as long as the first. */
export interface Ground {
  /** Which of the ready-made ones it is (rulebook-grounds.ts). */
  id?: string;
  name: string;
  rows: string[];
  /** About where each side begins, on a ground that is none of the ready-made ones: whoever joins later comes there. */
  begins?: Record<"with" | "against", Square>;
  /** All of it is under water: everybody there swims, whatever the square is besides (docs/rulebook.md R284). */
  deep?: true;
  /** How light it is there (rulebook-lit.ts, docs/rulebook.md R244). Left out of a fight begun before the app asked. */
  light?: Lighting;
}

/** Somebody's place: the top left square of the space they take up. */
export interface Stand extends Square {
  personId: number;
  size: CreatureSize;
}

/** playing-the-game/combat/movement-and-position/creature-size, the table "Creature Size and Space": how many squares wide a space is. Four Tiny creatures share a square; here each has one. */
const WIDE: Readonly<Record<CreatureSize, number>> = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };

export const wideOf = (size: CreatureSize): number => WIDE[size];
/** How many sizes apart two creatures are. */
const sizesApart = (a: CreatureSize, b: CreatureSize): number => Math.abs(CREATURE_SIZES.indexOf(a) - CREATURE_SIZES.indexOf(b));

export const sameSquare = (a: Square, b: Square): boolean => a.x === b.x && a.y === b.y;
export const keyOf = (s: Square): string => `${s.x},${s.y}`;

export const widthOf = (g: Ground): number => g.rows[0]?.length ?? 0;
export const heightOf = (g: Ground): number => g.rows.length;
/** What a square is. Off the edge of the ground is a wall. */
export const terrainAt = (g: Ground, s: Square): Terrain => (g.rows[s.y]?.[s.x] as Terrain | undefined) ?? "#";
/** Whether something fills the square: nobody stands there, and nothing passes through it. */
export const solidAt = (g: Ground, s: Square): boolean => "#T".includes(terrainAt(g, s));
const roughAt = (g: Ground, s: Square): boolean => "o~wd".includes(terrainAt(g, s));
/** Whether the water there is over everybody's head. */
export const deepAt = (g: Ground, s: Square): boolean => (g.deep === true ? !solidAt(g, s) : "Dd".includes(terrainAt(g, s)));
/** Whether any of the ground is water that somebody swims in. */
export const hasDeep = (g: Ground): boolean => g.deep === true || g.rows.some((row) => /d/i.test(row));
/** Whether somebody who takes up a space there is in over their head with all of it. */
export const allDeep = (g: Ground, at: Square, size: CreatureSize): boolean => squaresOf(at, size).every((s) => deepAt(g, s));
/** Every square that is water, by its key. */
export const waterOf = (g: Ground): string[] => g.rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === "w" || deepAt(g, { x, y }) ? [keyOf({ x, y })] : [])));

/** As far across as a pool is drawn at the most. */
const POOL_MOST = 4;

/** Every square of water that runs, by its key: what goes on past the edge of the ground, and is more than a pool there. What fills a whole side of it is a lake or the sea, and stands. */
export function runningOf(g: Ground): ReadonlySet<string> {
  const water = new Set(g.deep ? [] : waterOf(g));
  const runs = new Set<string>();
  const seen = new Set<string>();
  for (const first of water) {
    if (seen.has(first)) continue;
    const pool = [first];
    seen.add(first);
    for (const key of pool) {
      const [x, y] = key.split(",").map(Number) as [number, number];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const next = keyOf({ x: x + dx, y: y + dy });
          if (water.has(next) && !seen.has(next)) {
            seen.add(next);
            pool.push(next);
          }
        }
    }
    const along = ([0, 1] as const).map((axis) => pool.map((key) => Number(key.split(",")[axis])));
    const past = along.some((at, axis) => at.includes(0) || at.includes((axis === 0 ? widthOf(g) : heightOf(g)) - 1));
    const fills = along.some((at, axis) => [0, (axis === 0 ? widthOf(g) : heightOf(g)) - 1].some((side) => at.filter((n) => n === side).length === (axis === 0 ? heightOf(g) : widthOf(g))));
    if (past && !fills && along.some((at) => Math.max(...at) - Math.min(...at) >= POOL_MOST)) for (const key of pool) runs.add(key);
  }
  return runs;
}

/** The squares a space covers. */
export function squaresOf(at: Square, size: CreatureSize): Square[] {
  const wide = wideOf(size);
  return Array.from({ length: wide * wide }, (_, i) => ({ x: at.x + (i % wide), y: at.y + Math.floor(i / wide) }));
}

/** Whether all of a space is on the ground there, whatever fills it. */
const onGround = (g: Ground, at: Square, size: CreatureSize): boolean => squaresOf(at, size).every((s) => g.rows[s.y]?.[s.x] !== undefined);
/** Whether a space fits on the ground there, with nothing solid in it. */
export const fits = (g: Ground, at: Square, size: CreatureSize): boolean => squaresOf(at, size).every((s) => !solidAt(g, s));

type Space = Square & { size: CreatureSize };

export const overlap = (a: Space, b: Space): boolean => a.x < b.x + wideOf(b.size) && b.x < a.x + wideOf(a.size) && a.y < b.y + wideOf(b.size) && b.y < a.y + wideOf(a.size);

// ---- distance ---------------------------------------------------------------------------------

/** How many squares lie from one space to another, counted as the book counts a range. 1 for two who stand side by side, 0 for the same square. */
export function squaresApart(a: Space, b: Space): number {
  const gap = (p: number, wide: number, q: number, other: number): number => Math.max(0, q - (p + wide - 1), p - (q + other - 1));
  return Math.max(gap(a.x, wideOf(a.size), b.x, wideOf(b.size)), gap(a.y, wideOf(a.size), b.y, wideOf(b.size)));
}

export const feetApart = (a: Space, b: Space): number => squaresApart(a, b) * SQUARE_FEET;

// ---- walking ----------------------------------------------------------------------------------

/** Somebody else on the ground, as whoever walks sees them. */
export interface Other extends Stand {
  /** They are on the walker's side. */
  ally: boolean;
  /** They have the Incapacitated condition, whether by a blow or by a spell. */
  helpless: boolean;
  /** Whoever goes past them on wings, or they themselves, is high enough over the other to touch nothing of them (docs/rulebook.md R236). */
  off?: true;
  /** They are many small ones, and anybody can stop among them (rulebook-traits.ts; docs/rulebook.md R243). */
  swarm?: true;
  /** The walker keeps out of their space: what it does to whoever it touches it would do to a friend. */
  shut?: true;
}

export interface Walker extends Stand {
  /** Each foot costs 1 more: they crawl. */
  crawls?: boolean;
  /** Each foot costs 1 more: they drag somebody along. */
  drags?: boolean;
  /** They are in the air: no ground is Difficult Terrain to them. */
  flies?: true;
  /** They are over whatever water there is, on wings or held up by a spell. */
  dry?: true;
  /** They have a Swim Speed and go by it where the water is over their head. Whoever has none pays 1 foot more for each there. */
  swims?: true;
  /** Whom they cannot willingly come closer to: what they are Frightened of. */
  fears?: readonly Stand[];
  /** Other creatures and what fills a space stop them no more than Difficult Terrain does (docs/rulebook.md R243). */
  through?: true;
  /** Whose space they can stop in: anybody's, or an enemy's alone. */
  shares?: "all" | "foes";
}

/** Whether one of the two can stop in the other's space, by a Trait of theirs or of the other's (docs/rulebook.md R243). */
export const shares = (me: Pick<Walker, "shares">, o: Other): boolean => o.swarm === true || me.shares === "all" || (me.shares === "foes" && !o.ally);

/**
 * playing-the-game/combat/movement-and-position/moving-around-other-creatures: "you can pass through the space of an
 * ally, a creature that has the Incapacitated condition [...] a Tiny creature, or a creature that is two sizes larger or
 * smaller than you."
 */
export const passes = (me: Pick<Walker, "size" | "through" | "shares">, o: Other): boolean =>
  !o.shut && (o.ally || o.helpless || o.size === "tiny" || sizesApart(me.size, o.size) >= 2 || me.through === true || shares(me, o));

export interface Step extends Square {
  /** Feet of movement spent to get here. */
  feet: number;
  /** The square before it, by its key. Nothing for where they started. */
  from: string | null;
  /** They cannot stop here: "You can't willingly end a move in a space occupied by another creature." */
  taken: boolean;
  /** Something solid fills it, for whoever goes through such things. */
  inside?: true;
}

const AROUND: readonly Square[] = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => ({ x, y }))).filter((d) => d.x !== 0 || d.y !== 0);

/**
 * What one step from a square to the one beside it costs in feet, or null when it cannot be made. "Every foot of
 * movement in Difficult Terrain costs 1 extra foot, even if multiple things in a space count as Difficult Terrain."
 * rules-glossary/rules-definitions/swimming: "While you're swimming, each foot of movement costs 1 extra foot (2 extra
 * feet in Difficult Terrain). You ignore this extra cost if you have a Swim Speed and use it to swim."
 */
export function stepCost(g: Ground, me: Walker, others: readonly Other[], from: Square, to: Square): number | null {
  const solid = !fits(g, to, me.size);
  if (solid && !(me.through && onGround(g, to, me.size))) return null;
  // Past the corner of what fills its space nobody cuts across: both ways round it have to be open.
  if (!me.through && from.x !== to.x && from.y !== to.y && (!fits(g, { x: to.x, y: from.y }, me.size) || !fits(g, { x: from.x, y: to.y }, me.size))) return null;
  const here: Space = { ...to, size: me.size };
  const met = others.filter((o) => !o.off && overlap(here, o));
  if (met.some((o) => !passes(me, o))) return null;
  // rules-glossary/rules-definitions/frightened-condition: "You can't willingly move closer to the source of fear."
  if ((me.fears ?? []).some((f) => squaresApart(here, f) < squaresApart({ ...from, size: me.size }, f))) return null;
  const rough = solid || (!me.flies && squaresOf(to, me.size).some((s) => roughAt(g, s))) || met.some((o) => !o.ally && o.size !== "tiny");
  const swims = !me.dry && !me.swims && squaresOf(to, me.size).some((s) => deepAt(g, s));
  return SQUARE_FEET * (1 + (rough ? 1 : 0) + (swims ? 1 : 0) + (me.crawls ? 1 : 0) + (me.drags ? 1 : 0));
}

/**
 * Every square somebody can get to with so many feet, and what each costs. `avoid`: a step that is not to be made,
 * for whoever goes round what would strike at them; `spent` is what the way has cost once it is made.
 */
export function reachOf(g: Ground, me: Walker, others: readonly Other[], feet: number, avoid?: (from: Square, to: Square, spent: number) => boolean): Map<string, Step> {
  const best = new Map<string, Step>([[keyOf(me), { x: me.x, y: me.y, feet: 0, from: null, taken: false }]]);
  const open: Step[] = [...best.values()];
  /** How long the way to a square is on paper. */
  const long = new Map<string, number>([[keyOf(me), 0]]);
  const done = new Set<string>();
  while (open.length > 0) {
    let i = 0;
    for (let n = 1; n < open.length; n++) if (open[n]!.feet < open[i]!.feet || (open[n]!.feet === open[i]!.feet && long.get(keyOf(open[n]!))! < long.get(keyOf(open[i]!))!)) i = n;
    const at = open.splice(i, 1)[0]!;
    const from = keyOf(at);
    if (done.has(from)) continue;
    done.add(from);
    for (const d of AROUND) {
      const to = { x: at.x + d.x, y: at.y + d.y };
      const key = keyOf(to);
      if (done.has(key)) continue;
      const cost = stepCost(g, me, others, at, to);
      if (cost === null || at.feet + cost > feet || avoid?.(at, to, at.feet + cost)) continue;
      const was = best.get(key);
      // Of two ways that cost the same the straighter one is walked: a diagonal is kept for where it saves something.
      const far = long.get(from)! + Math.hypot(d.x, d.y);
      if (was && (was.feet < at.feet + cost || (was.feet === at.feet + cost && long.get(key)! <= far + 1e-9))) continue;
      long.set(key, far);
      const step: Step = { ...to, feet: at.feet + cost, from, taken: others.some((o) => overlap({ ...to, size: me.size }, o) && !shares(me, o)), ...(me.through && !fits(g, to, me.size) ? { inside: true as const } : {}) };
      best.set(key, step);
      open.push(step);
    }
  }
  return best;
}

/** The way to a square, without the one they start on. Null where it cannot be reached, or nobody can stop there. */
export function pathTo(reach: ReadonlyMap<string, Step>, to: Square): Square[] | null {
  let at = reach.get(keyOf(to));
  if (!at || at.taken) return null;
  const path: Square[] = [];
  while (at && at.from !== null) {
    path.unshift({ x: at.x, y: at.y });
    at = reach.get(at.from);
  }
  return path;
}

/** The squares in a straight line from one to another, without the one it begins on: as many as are between them, corners cut. */
export function straightTo(from: Square, to: Square): Square[] {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  return Array.from({ length: n }, (_, i) => ({ x: from.x + Math.round((dx * (i + 1)) / n), y: from.y + Math.round((dy * (i + 1)) / n) }));
}

/** What a way costs, step by step, or null when a step of it cannot be made or it ends on somebody. */
export function costOf(g: Ground, me: Walker, others: readonly Other[], path: readonly Square[]): number[] | null {
  const out: number[] = [];
  let from: Square = me;
  for (const to of path) {
    if (Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) !== 1) return null;
    const cost = stepCost(g, me, others, from, to);
    if (cost === null) return null;
    out.push(cost);
    from = to;
  }
  return others.some((o) => overlap({ x: from.x, y: from.y, size: me.size }, o) && !shares(me, o)) ? null : out;
}

/**
 * Whose reach a walk leaves, and at which step: "You can make an Opportunity Attack when a creature that you can see
 * leaves your reach. [...] The attack occurs right before it leaves your reach." `step` is the one that leaves it, so
 * the blow lands on the square before.
 */
export function leavesReach(me: Stand, path: readonly Square[], foes: readonly (Stand & { reach: number })[], /** Whether a step gives an opening at all. */ counts: (step: number) => boolean = () => true): { personId: number; step: number }[] {
  const out: { personId: number; step: number }[] = [];
  let from: Square = me;
  path.forEach((to, step) => {
    for (const f of foes) {
      if (!counts(step) || out.some((x) => x.personId === f.personId)) continue;
      if (feetApart({ ...from, size: me.size }, f) <= f.reach && feetApart({ ...to, size: me.size }, f) > f.reach) out.push({ personId: f.personId, step });
    }
    from = to;
  });
  return out;
}

/**
 * The nearest free place to a square where a space fits, the square itself among them. `ok`: what else it has to be.
 * Undefined when the ground has no such place.
 */
export function freeNear(g: Ground, to: Square, size: CreatureSize, others: readonly Stand[], ok: (s: Square) => boolean = () => true): Square | undefined {
  let best: { at: Square; far: number } | undefined;
  for (let y = 0; y < heightOf(g); y++) {
    for (let x = 0; x < widthOf(g); x++) {
      const at = { x, y };
      const far = Math.max(Math.abs(x - to.x), Math.abs(y - to.y)) * 100 + Math.hypot(x - to.x, y - to.y);
      if ((best && far >= best.far) || !fits(g, at, size) || others.some((o) => overlap({ ...at, size }, o)) || !ok(at)) continue;
      best = { at, far };
    }
  }
  return best?.at;
}

/**
 * Where somebody ends who is driven so many feet straight away from another: step by step along the line between
 * them, until something solid or somebody else is in the way.
 */
export function drivenFrom(g: Ground, me: Stand, by: Stand, others: readonly Stand[], feet: number): Square {
  const mid = (s: Stand): Square => ({ x: s.x + wideOf(s.size) / 2, y: s.y + wideOf(s.size) / 2 });
  const [a, b] = [mid(by), mid(me)];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = Math.max(Math.abs(dx), Math.abs(dy));
  const along = (wx: number, wy: number): Square => {
    let at: Square = { x: me.x, y: me.y };
    for (let n = 1; n <= Math.floor(feet / SQUARE_FEET); n++) {
      const to = { x: me.x + Math.round(wx * n), y: me.y + Math.round(wy * n) };
      const cut = to.x !== at.x && to.y !== at.y && (!fits(g, { x: to.x, y: at.y }, me.size) || !fits(g, { x: at.x, y: to.y }, me.size));
      if (cut || !fits(g, to, me.size) || others.some((o) => overlap({ ...to, size: me.size }, o))) break;
      at = to;
    }
    return at;
  };
  if (long > 0) return along(dx / long, dy / long);
  // In the very same space there is no line between the two: they go the way that has the most room.
  return ALL_WAYS.map(([wx, wy]) => along(wx, wy)).reduce((best, to) => (squaresApart({ ...me, ...to }, me) > squaresApart({ ...me, ...best }, me) ? to : best));
}
const ALL_WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;

/** Where somebody ends who is drawn so many feet straight toward another, step by step, until they are beside them or something is in the way. */
export function drawnTo(g: Ground, me: Stand, by: Stand, others: readonly Stand[], feet: number): Square {
  let at: Stand = me;
  for (let n = 0; n < Math.floor(feet / SQUARE_FEET) && squaresApart(at, by) > 1; n++) {
    const to = nearer(at, by);
    const cut = to.x !== at.x && to.y !== at.y && (!fits(g, { x: to.x, y: at.y }, me.size) || !fits(g, { x: at.x, y: to.y }, me.size));
    if (cut || !fits(g, to, me.size) || others.some((o) => overlap({ ...to, size: me.size }, o))) break;
    at = { ...at, ...to };
  }
  return { x: at.x, y: at.y };
}
/** The next square on the straight line from one to another. */
function nearer(me: Stand, by: Stand): Square {
  const mid = (s: Stand): Square => ({ x: s.x + wideOf(s.size) / 2, y: s.y + wideOf(s.size) / 2 });
  const [a, b] = [mid(me), mid(by)];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const long = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
  return { x: me.x + Math.round(dx / long), y: me.y + Math.round(dy / long) };
}

// ---- lines and cover --------------------------------------------------------------------------

/** Whether a line passes through the inside of a square. Along its edge, or through its corner, is not through it. */
function through(a: Square, b: Square, s: Square): boolean {
  const edge = 1e-6;
  let [from, to] = [0, 1];
  for (const [p, q, low] of [[a.x, b.x, s.x], [a.y, b.y, s.y]] as const) {
    const [min, max] = [low + edge, low + 1 - edge];
    const d = q - p;
    if (Math.abs(d) < 1e-9) {
      if (p <= min || p >= max) return false;
      continue;
    }
    const [t1, t2] = [(min - p) / d, (max - p) / d];
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  return to - from > 1e-6;
}

/** The squares between two points that a line passes through. */
function crossed(a: Square, b: Square): Square[] {
  const out: Square[] = [];
  for (let y = Math.floor(Math.min(a.y, b.y)); y <= Math.floor(Math.max(a.y, b.y)); y++) {
    for (let x = Math.floor(Math.min(a.x, b.x)); x <= Math.floor(Math.max(a.x, b.x)); x++) if (through(a, b, { x, y })) out.push({ x, y });
  }
  return out;
}

const INSET = 0.1;
const cornersOf = (s: Square): Square[] => [INSET, 1 - INSET].flatMap((dy) => [INSET, 1 - INSET].map((dx) => ({ x: s.x + dx, y: s.y + dy })));
const middleOf = (s: Square): Square => ({ x: s.x + 0.5, y: s.y + 0.5 });

/**
 * How much cover somebody has from another. playing-the-game/combat/cover: Half is "Another creature or an object
 * that covers at least half of the target", Three-Quarters "An object that covers at least three-quarters of the
 * target", Total "An object that covers the whole target". How much is covered the book leaves to whoever runs the
 * game; here lines go from the middle of a square of the attacker's to the four corners of every square of the
 * target's, and the share of them that is stopped is the share that is covered. Of an attacker's squares the one that
 * sees most counts. What is solid stops a line whole; a creature or something low gives half at the most.
 */
export const coverOf = (g: Ground, from: Space, to: Space, between: readonly Stand[] = []): Cover => coverPast(g, squaresOf(from, from.size).map(middleOf), squaresOf(from, from.size), to, between);

/** The same from the point a spell's area goes out from: what stands between it and somebody covers them from the spell. */
export const coverFrom = (g: Ground, point: Square, to: Space, between: readonly Stand[] = []): Cover => coverPast(g, [point], [], to, between);

function coverPast(g: Ground, eyes: readonly Square[], mine: readonly Square[], to: Space, between: readonly Stand[]): Cover {
  const rank: Readonly<Record<Cover, number>> = { none: 0, half: 1, "three-quarters": 2, total: 3 };
  const theirs = squaresOf(to, to.size);
  const own = new Set([...mine, ...theirs].map(keyOf));
  const bodies = new Set(between.flatMap((b) => squaresOf(b, b.size).map(keyOf)));
  const corners = theirs.flatMap(cornersOf);
  let best: Cover = "total";
  for (const eye of eyes) {
    let [hard, soft] = [0, 0];
    for (const c of corners) {
      const met = crossed(eye, c).filter((s) => !own.has(keyOf(s)));
      if (met.some((s) => solidAt(g, s))) hard += 1;
      else if (met.some((s) => terrainAt(g, s) === "o" || bodies.has(keyOf(s)))) soft += 1;
    }
    const [walls, all] = [hard / corners.length, (hard + soft) / corners.length];
    const cover: Cover = walls === 1 ? "total" : walls >= 0.75 ? "three-quarters" : all >= 0.5 ? "half" : "none";
    if (rank[cover] < rank[best]) best = cover;
  }
  return best;
}

/** Whether nothing solid stands on the line between two points, given in squares and parts of a square. */
export const clearLine = (g: Ground, a: Square, b: Square): boolean => !crossed(a, b).some((s) => solidAt(g, s));

// ---- the shapes of spells ---------------------------------------------------------------------
//
// rules-glossary/rules-definitions/area-of-effect. Which spell has which, and where one may be put, is in
// rulebook-zone.ts.

/** "square": a square on the ground, or a Cube that is put somewhere and not cast from its caster's hands, by its middle. */
export type AreaShape = "cone" | "cube" | "cylinder" | "emanation" | "line" | "sphere" | "square";

export interface AreaAt {
  shape: AreaShape;
  /** The Cone's length, the Cube's or the square's side, the Line's length, the radius of a Sphere or a Cylinder, how far an Emanation goes. */
  feet: number;
  /** A Line's width. 5 feet when left out. */
  wide?: number;
  /**
   * The point of origin, in squares and parts of a square: a corner for a Sphere or a Cylinder, the middle of a square, the point on the
   * caster's edge a Cone, a Cube or a Line goes out from. For an Emanation the space it goes out from.
   */
  from: Square & { size?: CreatureSize };
  /** Where a Cone, a Cube or a Line goes, as a point it is aimed at. */
  to?: Square;
}

/** The squares an area covers: those whose middle lies in it, with no wall between them and the point of origin. */
export function areaSquares(g: Ground, a: AreaAt): Square[] {
  const long = a.feet / SQUARE_FEET;
  const slack = 1e-6;
  const all = Array.from({ length: heightOf(g) }, (_, y) => Array.from({ length: widthOf(g) }, (_, x) => ({ x, y }))).flat();
  if (a.shape === "emanation") {
    // "An Emanation is an area of effect that extends in straight lines from a creature or an object in all
    // directions. [...] An Emanation's origin (creature or object) isn't included in the area of effect unless its creator decides otherwise."
    const from: Space = { x: a.from.x, y: a.from.y, size: a.from.size ?? "medium" };
    const own = squaresOf(from, from.size);
    return all.filter((s) => {
      const far = squaresApart(from, { ...s, size: "medium" });
      return far >= 1 && far <= long && !solidAt(g, s) && own.some((o) => clearLine(g, middleOf(o), middleOf(s)));
    });
  }
  const [dx, dy] = [(a.to?.x ?? a.from.x + 1) - a.from.x, (a.to?.y ?? a.from.y) - a.from.y];
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const inside = (s: Square): boolean => {
    const [px, py] = [s.x + 0.5 - a.from.x, s.y + 0.5 - a.from.y];
    const along = px * ux + py * uy;
    const across = Math.abs(px * uy - py * ux);
    switch (a.shape) {
      case "sphere":
      case "cylinder":
        return Math.hypot(px, py) <= long + slack;
      case "square":
        return Math.abs(px) <= long / 2 && Math.abs(py) <= long / 2;
      // "A Cone's width at any point along its length is equal to that point's distance from the point of origin."
      case "cone":
        return along > 0 && along <= long + slack && across <= along / 2 + slack;
      case "line":
        return along > 0 && along <= long + slack && across <= (a.wide ?? 5) / SQUARE_FEET / 2 + slack;
      // The point of origin lies "anywhere on a face of the Cube": here the middle of the face, and the Cube lies square with the ground.
      case "cube": {
        const flat = Math.abs(dx) >= Math.abs(dy);
        const [out, side] = flat ? [px * Math.sign(dx || 1), py] : [py * Math.sign(dy || 1), px];
        return out > 0 && out <= long + slack && side > -long / 2 - slack && side <= long / 2 - slack;
      }
      default:
        return false;
    }
  };
  return all.filter((s) => !solidAt(g, s) && inside(s) && clearLine(g, a.from, middleOf(s)));
}
