// The area of a spell on the map of a fight (docs/rulebook.md R132): which spell fills what, where it may be put, who
// is caught in it, and the areas that stay.
//
// rules-glossary/rules-definitions/area-of-effect: "An area of effect has a point of origin, a location from which the
// effect's energy erupts. The rules for each shape specify how to position its point of origin." A Sphere and a Cylinder are put on a corner of the grid, and a square and a Cube that is
// put somewhere by the middle of it. A Cone, a Line and a Cube that come from their caster go out from the edge of the
// caster's own space toward the point that is aimed at.

import { gapOf } from "./rulebook-aloft.ts";
import { ownDoes } from "./rulebook-own-now.ts";
import type { Given } from "./rulebook-lasting.ts";
import type { Board } from "./rulebook-board.ts";
import { standOf } from "./rulebook-board.ts";
import { outOfReach } from "./rulebook-wards.ts";
import { AROUND_STEP, type Walks } from "./rulebook-area.ts";
import type { Spill } from "./rulebook-spills.ts";
import { SQUARE_FEET, areaSquares, clearLine, feetApart, keyOf, overlap, sameSquare, squaresApart, squaresOf, reachOf, fits, terrainAt, wideOf, type AreaAt, type AreaShape, type Ground, type Square, type Stand } from "./rulebook-map.ts";

/** What a spell fills. */
export interface SpellArea {
  shape: AreaShape;
  feet: number;
  /** How many feet more it has for each spell slot level above the spell's own: "The fog's radius increases by 20 feet for each spell slot level above 1." */
  grows?: { by: number; above: number };
  /** A Line's width. */
  wide?: number;
  /** It goes out from its caster. */
  self?: true;
  /** Its words let the caster choose whom of those in it it is for: "each creature of your choice". */
  choose?: true;
  /**
   * It stays on the ground, and the app keeps nothing else of it: the map shows where it is, and what it does there is
   * for the story to tell. `rough`: it is Difficult Terrain.
   */
  stays?: "rough" | "plain";
  /**
   * It is a thing that fills the middle square, and the rest is the ground within 5 feet of that. It is made where
   * nobody stands, and later its caster rolls it this many feet over the ground (Flaming Sphere; docs/rulebook.md R247).
   */
  rolls?: number;
  /** It is around its caster, themselves in it, and goes where they go: a Darkness on something they carry (docs/rulebook.md R249). */
  rides?: true;
}

const ball = (feet: number, more: Partial<SpellArea> = {}): SpellArea => ({ shape: "sphere", feet, ...more });
const pillar = (feet: number, more: Partial<SpellArea> = {}): SpellArea => ({ shape: "cylinder", feet, ...more });
const patch = (feet: number, more: Partial<SpellArea> = {}): SpellArea => ({ shape: "square", feet, ...more });
const cone = (feet: number): SpellArea => ({ shape: "cone", feet, self: true });
const line = (feet: number, wide = 5): SpellArea => ({ shape: "line", feet, wide, self: true });

/** By the spell's name in the book. A spell that is not here is aimed at people, as it always was. */
export const SPELL_AREAS: Readonly<Record<string, SpellArea>> = {
  "Acid Splash": ball(5),
  "Black Tentacles": patch(20, { stays: "rough" }),
  "Burning Hands": cone(15),
  // "Each creature within 5 feet of that point makes a Dexterity saving throw"
  "Call Lightning": ball(5),
  "Calm Emotions": ball(20),
  "Circle of Death": ball(60),
  Cloudkill: ball(20, { stays: "plain" }),
  "Color Spray": cone(15),
  "Cone of Cold": cone(60),
  Confusion: ball(10, { grows: { by: 5, above: 4 } }),
  Darkness: ball(15),
  // What both do is give light (rulebook-lamps.ts; docs/rulebook.md R245). Dancing Lights: four of them, each within 20
  // feet of another.
  "Dancing Lights": patch(20, { stays: "plain" }),
  Daylight: ball(60, { stays: "plain" }),
  "Delayed Blast Fireball": ball(20, { stays: "plain" }),
  Entangle: patch(20),
  "Faerie Fire": patch(20),
  Fear: cone(30),
  Fireball: ball(20),
  "Flame Strike": pillar(10),
  // "a 5-foot-diameter sphere of fire", and "within 5 feet of the sphere" on every side of it.
  "Flaming Sphere": patch(15, { rolls: 30 }),
  "Fog Cloud": ball(20, { grows: { by: 20, above: 1 } }),
  "Freezing Sphere": ball(60),
  Grease: patch(10),
  // "within 10 feet of the guardian", which is Large: its own 10 feet, and 10 more on every side.
  "Guardian of Faith": patch(30),
  "Gust of Wind": line(60, 10),
  "Hypnotic Pattern": patch(30),
  "Ice Storm": pillar(20),
  "Incendiary Cloud": ball(20, { stays: "plain" }),
  "Insect Plague": ball(20, { stays: "rough" }),
  "Lightning Bolt": line(100),
  "Mass Cure Wounds": ball(30, { choose: true }),
  Moonbeam: pillar(5),
  "Prismatic Spray": cone(60),
  Shatter: ball(10),
  Silence: ball(20, { stays: "plain" }),
  Sleep: ball(5, { choose: true }),
  "Sleet Storm": pillar(20),
  Slow: patch(40, { choose: true }),
  "Spike Growth": ball(20),
  "Spirit Guardians": { shape: "emanation", feet: 15, self: true, choose: true },
  "Stinking Cloud": ball(20),
  Sunbeam: line(60),
  Sunburst: ball(60),
  Thunderwave: { shape: "cube", feet: 15, self: true },
  "Vitriolic Sphere": ball(20),
  Web: patch(20),
  Weird: ball(30, { choose: true }),
  "Zone of Truth": ball(15, { stays: "plain" }),
};

/** The area of a spell, as large as a spell slot of that level makes it. */
export function spellArea(name: string, slot = 0): SpellArea | undefined {
  const area = SPELL_AREAS[name] ?? ownDoes(name)?.area;
  const more = area?.grows ? area.grows.by * Math.max(0, slot - area.grows.above) : 0;
  return area && more > 0 ? { ...area, feet: area.feet + more } : area;
}

/** What is chosen with a casting of Darkness to have it go along with whoever casts it. */
export const CARRIED = "On something they pick up";
/**
 * The spells that are cast on a thing as well as at a place. spells/spell-descriptions/darkness: "Alternatively, you
 * cast the spell on an object that isn't being worn or carried, causing the Darkness to fill a 15-foot Emanation
 * originating from that object." A stone at their feet is one until they pick it up, and from then on it goes with them.
 */
const ON_A_THING: Readonly<Record<string, SpellArea>> = { Darkness: { shape: "emanation", feet: 15, self: true, rides: true } };
export const castOnThing = (name: string): boolean => ON_A_THING[name] !== undefined;
/** The area of one casting of a spell, by what was chosen with it. */
export const areaCast = (name: string, slot: number, choice: string): SpellArea | undefined => (choice === CARRIED ? ON_A_THING[name] : undefined) ?? spellArea(name, slot);

/** What it is, for the screen: "a 20-foot-radius Sphere". */
export const areaWords = (a: SpellArea): string =>
  a.rolls
    ? "a square of fire and the 5 feet around it"
    : a.shape === "line"
    ? `a Line ${a.feet} feet long and ${a.wide ?? 5} feet wide`
    : a.shape === "sphere" || a.shape === "cylinder"
      ? `a ${a.feet}-foot-radius ${a.shape === "sphere" ? "Sphere" : "Cylinder"}`
      : `a ${a.feet}-foot ${a.shape === "square" ? "square" : `${a.shape[0]!.toUpperCase()}${a.shape.slice(1)}`}`;

/** Whether the player says where it goes. An Emanation is about its caster wherever they are. */
export const isAimed = (a: SpellArea): boolean => a.shape !== "emanation";

/** The nearest point to one on the ground that such an area can be put on: a corner, or the middle of a square for a square with an odd number of them to a side. */
export function snapped(a: SpellArea, p: Square): Square {
  if (a.self) return p;
  if (a.shape === "square" && (a.feet / SQUARE_FEET) % 2 === 1) return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

/** A spell's area from where its caster stands, toward a point or on it. */
export function areaAt(a: SpellArea, me: Stand, point: Square): AreaAt {
  const shape = { shape: a.shape, feet: a.feet, ...(a.wide !== undefined ? { wide: a.wide } : {}) };
  if (a.shape === "emanation") return { ...shape, from: { x: me.x, y: me.y, size: me.size } };
  if (!a.self) return { ...shape, from: snapped(a, point) };
  const half = wideOf(me.size) / 2;
  const mid = { x: me.x + half, y: me.y + half };
  let [dx, dy] = [point.x - mid.x, point.y - mid.y];
  if (Math.hypot(dx, dy) < 0.01) [dx, dy] = [0, -1];
  // A Cube lies square with the ground, so it goes out from one of the four sides.
  if (a.shape === "cube") [dx, dy] = Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  const long = Math.max(Math.abs(dx), Math.abs(dy));
  const from = { x: mid.x + (dx / long) * half, y: mid.y + (dy / long) * half };
  return { ...shape, from, to: { x: from.x + dx, y: from.y + dy } };
}

/** How many feet a point on the ground is from somebody's space. */
export function feetTo(me: Stand, p: Square): number {
  const gap = (at: number, from: number): number => Math.max(0, from - at, at - (from + wideOf(me.size)));
  return Math.ceil(Math.max(gap(p.x, me.x), gap(p.y, me.y)) - 1e-6) * SQUARE_FEET;
}

/**
 * Why an area cannot be put there, or nothing. spells/casting-spells/range: "A spell's range indicates how far from the
 * spellcaster the spell's effect can originate". Behind a wall the book has the point "on the near side of the
 * obstruction": the map asks for that to be pointed at. `most`: the range in feet.
 */
export function areaWhy(ground: Ground, me: Stand, a: SpellArea, at: AreaAt, most: number | null): string {
  if (a.self) return "";
  // A thing that rolls is as far off as the square it is in. The point of origin of a Cube lies on its face, so of a square the nearest edge counts.
  const far = a.rolls ? feetApart(me, coreOf(at)) : feetTo(me, a.shape === "square" ? { x: nearest(me.x, wideOf(me.size), at.from.x, a.feet), y: nearest(me.y, wideOf(me.size), at.from.y, a.feet) } : at.from);
  if (most !== null && far > most) return `That is ${far} feet away, and the spell reaches ${most} feet. Put it nearer.`;
  const eyes = squaresOf(me, me.size).map((s) => ({ x: s.x + 0.5, y: s.y + 0.5 }));
  if (!eyes.some((e) => clearLine(ground, e, at.from))) return "Something solid stands in the way of that point. Put it on the near side of that.";
  return "";
}

/** The place on a square's side nearest to a space, along one axis. */
function nearest(me: number, wide: number, mid: number, feet: number): number {
  const half = feet / SQUARE_FEET / 2;
  const own = Math.max(me, Math.min(me + wide, mid));
  return Math.max(mid - half, Math.min(mid + half, own));
}

/** spells/spell-descriptions/moonbeam: "move the Cylinder up to 60 feet". */
const STEERS_FEET = 60;

/** The square a thing that rolls is in. */
export const coreOf = (at: AreaAt): Stand => ({ personId: 0, x: Math.floor(at.from.x), y: Math.floor(at.from.y), size: "medium" });
/** Who stands in the very square it is in. */
export const inCore = (at: AreaAt, there: readonly Stand[]): Stand[] => there.filter((s) => overlap(coreOf(at), s));

/**
 * Why it does not roll from one place to the other, or nothing. spells/spell-descriptions/flaming-sphere: "As a Bonus
 * Action, you can move the sphere up to 30 feet, rolling it along the ground. If you move the sphere into a creature's
 * space, that creature makes the save against the sphere, and the sphere stops moving for the turn." So whoever is not
 * to be burned is rolled around. "When you move the sphere, you can direct it over barriers up to 5 feet tall": what is
 * low on the ground is no hindrance, and a wall is.
 */
function rollsWhy(ground: Ground, feet: number, was: AreaAt, at: AreaAt, there: readonly Stand[]): string {
  const [from, to] = [coreOf(was), coreOf(at)];
  const into = inCore(at, there);
  // Rolled off and back again, it comes into their space once more.
  if (sameSquare(from, to)) return into.length > 0 ? "" : "It is there already. Press where it rolls to.";
  const level: Ground = { ...ground, rows: ground.rows.map((row) => row.replace(/[o~w]/g, ".")) };
  if (!fits(level, to, "medium")) return "Something solid fills that place.";
  const others = there.filter((s) => !into.includes(s) && !overlap(from, s)).map((s) => ({ ...s, ally: false, helpless: false, shut: true as const }));
  if (reachOf(level, from, others, feet).has(keyOf(to))) return "";
  const straight = squaresApart(from, to) * SQUARE_FEET;
  return straight > feet ? `That is ${straight} feet from where it is, and it rolls up to ${feet} feet at a time.` : `Nothing leads there within ${feet} feet: it rolls around walls, and stops at the first one whose space it comes into.`;
}

/**
 * Why an area cannot be put there as the spell is cast, or moved there where it lies already (`was`), or nothing.
 * `there`: everybody who stands on the ground.
 */
export function laidWhy(ground: Ground, me: Stand, a: SpellArea, at: AreaAt, most: number | null, was: AreaAt | undefined, there: readonly Stand[]): string {
  if (was && a.rolls) return rollsWhy(ground, a.rolls, was, at, there);
  if (was) {
    const moved = a.self ? 0 : Math.max(Math.abs(at.from.x - was.from.x), Math.abs(at.from.y - was.from.y)) * SQUARE_FEET;
    return moved > STEERS_FEET ? `That is ${moved} feet from where it is, and it moves up to ${STEERS_FEET} feet at a time.` : "";
  }
  return areaWhy(ground, me, a, at, most) || (a.rolls && inCore(at, there).length > 0 ? "Somebody stands there, and it is made in a free space. Put it beside them." : "");
}

/** Whether somebody's space is in these squares, with any part of it. */
export const isIn = (squares: ReadonlySet<string>, s: Stand): boolean => squaresOf(s, s.size).some((q) => squares.has(keyOf(q)));

/**
 * Whether an area gets to somebody who stands there. What an Emanation goes out from is not in it, and whoever is in that
 * one's own space is: a Fire Elemental that stands over somebody burns them too. `by`: who that is.
 */
export const isCaught = (at: AreaAt, squares: ReadonlySet<string>, s: Stand, by: number): boolean =>
  isIn(squares, s) || (at.shape === "emanation" && s.personId !== by && overlap({ x: at.from.x, y: at.from.y, size: at.from.size ?? "medium" }, s));

/** Whether somebody stands in an Emanation around another: some of their space is in it, nothing solid is between, neither is too high up for it, and neither has been swallowed by somebody else. */
export function standsAround(board: Board, on: readonly Given[], from: Stand, to: Stand, feet: number): boolean {
  const at: AreaAt = { shape: "emanation", feet, from: { x: from.x, y: from.y, size: from.size } };
  return outOfReach(on, { id: from.personId, name: "" }, { id: to.personId, name: "" }) === "" && gapOf(on, from.personId, to.personId) <= feet && isCaught(at, squaresIn(board.ground, at), to, from.personId);
}

export const squaresIn = (ground: Ground, at: AreaAt): Set<string> => new Set(areaSquares(ground, at).map(keyOf));

/**
 * The best place for an area when nobody says where: everyone in `must` is in it, then as many of `want` and as few of
 * `spare` as can be, and then the place nearest to the middle of those it is for. Null when there is none. `why`: why it
 * cannot be somewhere, where that hangs on more than the range and the walls.
 */
export function bestArea(ground: Ground, me: Stand, a: SpellArea, most: number | null, must: readonly Stand[], want: readonly Stand[], spare: readonly Stand[], why: (at: AreaAt) => string = (at) => areaWhy(ground, me, a, at, most)): AreaAt | null {
  if (a.shape === "emanation") return areaAt(a, me, me);
  const middle = (s: Stand): Square => ({ x: s.x + wideOf(s.size) / 2, y: s.y + wideOf(s.size) / 2 });
  const aims = must.length > 0 ? must : want;
  const reach = a.feet / SQUARE_FEET + 2;
  const points: Square[] = [];
  if (a.self) {
    for (let n = 0; n < 48; n++) points.push({ x: middle(me).x + Math.cos((n * Math.PI) / 24) * 9, y: middle(me).y + Math.sin((n * Math.PI) / 24) * 9 });
    points.push(...aims.map(middle));
  } else {
    for (let y = 0; y <= ground.rows.length; y++)
      for (let x = 0; x <= (ground.rows[0]?.length ?? 0); x++) {
        const p = snapped(a, { x, y });
        if (aims.length === 0 || aims.some((s) => Math.max(Math.abs(middle(s).x - p.x), Math.abs(middle(s).y - p.y)) <= reach)) points.push(p);
      }
  }
  const mid = aims.length > 0 ? { x: aims.reduce((n, s) => n + middle(s).x, 0) / aims.length, y: aims.reduce((n, s) => n + middle(s).y, 0) / aims.length } : middle(me);
  let best: { at: AreaAt; worth: number; off: number } | null = null;
  for (const p of points) {
    const at = areaAt(a, me, p);
    if (why(at)) continue;
    const squares = squaresIn(ground, at);
    if (!must.every((s) => isIn(squares, s))) continue;
    const worth = want.filter((s) => isIn(squares, s)).length - 2 * spare.filter((s) => isIn(squares, s)).length;
    const off = Math.hypot(p.x - mid.x, p.y - mid.y);
    if (!best || worth > best.worth || (worth === best.worth && off < best.off - 1e-9)) best = { at, worth, off };
  }
  return best?.at ?? null;
}

// ---- what is spilled out of a pack (docs/rulebook.md R238) ------------------------------------

/** What it covers, as a spell's area is written. */
export const spillArea = (s: Spill): SpellArea => patch(s.feet, { stays: "plain" });

/**
 * Why it cannot be laid there, or nothing. equipment/adventuring-gear/ball-bearings-1-gp: "They spread to cover a level,
 * 10-foot-square area within 10 feet of yourself." The whole of the square lies within those feet, where a spell's only
 * begins there. `there`: everybody who stands somewhere, for a trap nobody steps on who is on it already.
 */
export function spillWhy(ground: Ground, me: Stand, s: Spill, at: AreaAt, there: readonly Stand[]): string {
  const squares = areaSquares(ground, at);
  if (squares.length === 0) return "There is no ground there to lay it on.";
  const far = Math.max(...squares.map((q) => feetApart(me, { ...q, size: "medium" })));
  if (far > s.within) return `Part of that is ${far} feet away, and the whole of it lies within ${s.within} feet of them. Put it nearer.`;
  const eyes = squaresOf(me, me.size).map((q) => ({ x: q.x + 0.5, y: q.y + 0.5 }));
  if (!eyes.some((e) => clearLine(ground, e, at.from))) return "Something solid stands in the way of that place.";
  if (s.level && squares.some((q) => terrainAt(ground, q) === "o")) return "That is no level ground: something stands on part of it. Put it beside that.";
  if (s.once && there.some((o) => isIn(new Set(squares.map(keyOf)), o))) return "Somebody stands there, and a trap is for whoever steps on it. Put it on a free square.";
  return "";
}

/** Where it goes when nobody says: the nearest place to an enemy that nobody stands in, and of two as near the one nearer to whoever lays it. */
export function bestSpill(ground: Ground, me: Stand, s: Spill, there: readonly Stand[], foes: readonly Stand[]): AreaAt | null {
  const area = spillArea(s);
  const middle = (o: Stand): Square => ({ x: o.x + wideOf(o.size) / 2, y: o.y + wideOf(o.size) / 2 });
  const off = (p: Square, o: Stand): number => Math.hypot(p.x - middle(o).x, p.y - middle(o).y);
  const near = foes.toSorted((a, b) => off(middle(me), a) - off(middle(me), b))[0];
  const most = s.within / SQUARE_FEET + 2;
  let best: { at: AreaAt; on: number; foe: number; own: number } | null = null;
  for (let y = Math.floor(me.y) - most; y <= me.y + wideOf(me.size) + most; y++)
    for (let x = Math.floor(me.x) - most; x <= me.x + wideOf(me.size) + most; x++) {
      const at = areaAt(area, me, { x, y });
      if (spillWhy(ground, me, s, at, there)) continue;
      const squares = squaresIn(ground, at);
      // A square that is part wall covers less than it could.
      const on = there.filter((o) => isIn(squares, o)).length + ((s.feet / SQUARE_FEET) ** 2 - squares.size) / 10;
      const foe = near ? off(at.from, near) : 0;
      const own = off(at.from, me);
      if (!best || on < best.on || (on === best.on && (foe < best.foe - 1e-9 || (foe < best.foe + 1e-9 && own < best.own - 1e-9)))) best = { at, on, foe, own };
    }
  return best?.at ?? null;
}

// ---- the areas that stay ------------------------------------------------------------------------

/** One of them, on the map as it stands. */
export interface Zone {
  /** What keeps it: on its caster, as "lays" for one that lies where it was put and "emanates" for one around them. */
  given: Given;
  squares: Set<string>;
}

/** Where an area that stays is now: where it was put, or around whoever it goes along with. */
export function liesAt(board: Board, g: Given): AreaAt | undefined {
  if (g.what !== "lays" || !g.at || g.carrier === undefined) return g.what === "lays" ? g.at : undefined;
  const s = standOf(board, g.carrier);
  return s && { ...g.at, from: { x: s.x, y: s.y, size: s.size } };
}

/**
 * The squares one of them fills now. Whoever it goes along with is in it: what it comes from is a thing of theirs, and
 * of an Emanation around themselves "isn't included in the area of effect unless its creator decides otherwise".
 */
export function laidSquares(board: Board, g: Given): Set<string> {
  const at = liesAt(board, g);
  if (!at) return new Set();
  const squares = squaresIn(board.ground, at);
  if (g.carrier !== undefined) for (const s of squaresOf(at.from, at.from.size ?? "medium")) squares.add(keyOf(s));
  return squares;
}

/** Every area that stays, with the squares it fills now. */
export function zonesOf(on: readonly Given[], board: Board): Zone[] {
  return on.flatMap((g): Zone[] => {
    if (g.what === "lays" && g.at) return [{ given: g, squares: laidSquares(board, g) }];
    const me = g.what === "emanates" ? standOf(board, g.personId) : undefined;
    // Whoever shares its caster's space is in it as well, and the caster and their friends are spared it (area.ts).
    return me ? [{ given: g, squares: new Set([...squaresIn(board.ground, { shape: "emanation", feet: (g.out ?? 0) - AROUND_STEP, from: { x: me.x, y: me.y, size: me.size } }), ...squaresOf(me, me.size).map(keyOf)]) }] : [];
  });
}

/** An area as somebody who walks meets it, and as the screen draws it. */
export interface AreaView {
  by: number;
  source: string;
  squares: string[];
  /** It is Difficult Terrain. */
  rough: boolean;
  /** The square of the thing it is about, for one that rolls. */
  sits?: Square;
}

export interface AreaMet extends AreaView {
  /** It asks something of whoever comes in: they go round it where they can. */
  asks: boolean;
  /** Feet of Speed whoever is in it has less, when it halves theirs and they are not in it yet. */
  slows: number;
  /**
   * Travelling in it hurts (Spike Growth, docs/rulebook.md R136): what every `per` feet travelled there deal. They go
   * round it where they can.
   */
  hurts?: Walks;
  /** They would rather not end a turn there, and go round it where they can (docs/rulebook.md R275). */
  shun?: true;
}

/** The ground as whoever walks finds it: with the areas that are Difficult Terrain laid over it. */
export function walkedGround(ground: Ground, areas: readonly AreaView[]): Ground {
  const rough = new Set(areas.filter((a) => a.rough).flatMap((a) => a.squares));
  if (rough.size === 0) return ground;
  return { ...ground, rows: ground.rows.map((row, y) => [...row].map((c, x) => (!rough.has(`${x},${y}`) ? c : c === "." ? "~" : c === "D" ? "d" : c)).join("")) };
}

export const samePlace = (a: AreaAt, b: AreaAt): boolean => sameSquare(a.from, b.from);
