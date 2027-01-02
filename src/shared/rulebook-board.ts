// Where everyone stands in a fight that is on a map, read back from the story's lines (docs/rulebook.md R131), and
// what follows from it for a walk, a blow and a shot.
//
// A line that puts a fight on a ground carries the ground and everybody's square; a walk, a shove or a jump in a blink
// carries the squares of whoever it moved. Nothing else is kept, so Undo takes a step back with its line. A fight whose
// lines hold no ground has no board, and is played as it always was.

import type { AttackRoll, Cover } from "./rulebook-attack.ts";
import { areaOf, reachFeet } from "./rulebook-area.ts";
import type { FightEvent, FightState } from "./rulebook-fight.ts";
import { isDungeonGround } from "./dungeon.ts";
import type { Jump } from "./rulebook-classes.ts";
import { blinksWith } from "./rulebook-lasting.ts";
import type { LightView, Lighting } from "./rulebook-lit.ts";
import { SQUARE_FEET, costOf, coverOf, deepAt, drawnTo, drivenFrom, feetApart, freeNear, leavesReach, passes, pathTo, reachOf, sameSquare, squaresApart, squaresOf, straightTo, wideOf, type AreaAt, type Ground, type Other, type Square, type Stand, type Step, type Walker } from "./rulebook-map.ts";
import type { Apart } from "./rulebook-tell.ts";
import type { Cost } from "./rulebook-turn.ts";
import { dragsWhy, shortWhy, type Armed, type Swimmer } from "./rulebook-water.ts";
import { isIn, walkedGround, type AreaMet, type AreaView } from "./rulebook-zone.ts";

/** What a line of a fight says of the map. */
export interface OnMap {
  /** The fight is on this ground from here on, or on none. */
  ground?: Ground | null;
  /** Whoever stands somewhere else after it. With a ground: everyone. */
  stands?: Stand[];
  /** A casting's area, where it was put (docs/rulebook.md R132). */
  area?: AreaAt;
  /** How light it is there from here on, on the ground the fight is on (docs/rulebook.md R244). */
  light?: Lighting;
}

/** What of a line the board is read from. */
export interface BoardLine {
  fight?: FightEvent;
  board?: OnMap;
  attack?: Partial<Pick<AttackRoll, "personId" | "targetId" | "mastery">>;
  cast?: { personId: number; spell?: string; fizzled?: unknown };
  use?: { personId: number; action: string; jump?: Jump };
  /** A Legendary Action that lets them be somewhere else at once, so many feet away. */
  legend?: { personId: number; lands?: number };
  away?: readonly Apart[];
  gives?: readonly { what: string; personId: number; by: number }[];
  lifts?: readonly { what?: string; personId: number; by?: number }[];
}

export interface Board {
  ground: Ground;
  stands: Stand[];
  /** Whoever has been swallowed (docs/rulebook.md R234), where the one that did it stands. They take no square, and are not among `stands`. */
  inside?: Inside[];
  /** Who is somewhere else in a blink and has not said where yet, and how many feet away at the most. */
  blinks: Map<number, Blink>;
}

export interface Inside extends Stand {
  /** Who swallowed them. */
  by: number;
  /** They are in that one's space and no farther in (docs/rulebook.md R235): whoever gets at that one gets at them. How large that one is. */
  open?: Stand["size"];
  /** They are in that one's body and have it (docs/rulebook.md R276): what they do is done from that one's space, and where they walk that one goes. */
  has?: true;
}

/**
 * A jump in a blink: how far it goes, whether the place need not be seen, and who comes along. `leaps`: they jump there
 * with their legs, out of the reach of whoever stands beside them.
 */
export interface Blink {
  feet: number;
  unseen?: true;
  brings?: number;
  leaps?: true;
  /** Out of one tree and into another within so many feet of it (docs/rulebook.md R279). `feet` is as far as that can come to. */
  trees?: number;
}

type Space = Omit<Stand, "personId">;
/** monsters-a-z/dryad: "within 5 feet of a Large or bigger tree". */
export const TREE_FEET = 5;
/** The trees of a ground. What fills a square under the earth is a statue or a stair, and no tree. */
const treesOf = (ground: Ground): Square[] => (isDungeonGround(ground) ? [] : ground.rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === "T" ? [{ x, y }] : []))));
const byTree = (at: Space, tree: Square): boolean => feetApart(at, { ...tree, size: "medium" }) <= TREE_FEET;
/** The trees somebody could step into from there, each with those they could come out of. */
export const treePairs = (ground: Ground, at: Space, feet: number): { into: Square; out: Square[] }[] =>
  ((all) => all.filter((t) => byTree(at, t)).map((into) => ({ into, out: all.filter((t) => !sameSquare(t, into) && feetApart({ ...t, size: "medium" }, { ...into, size: "medium" }) <= feet) })))(treesOf(ground));
/** Whether a jump in a blink can end on a square as far as its own way of going is concerned: anywhere, but for one that goes from tree to tree. */
export const comesOut = (ground: Ground, from: Space, to: Space, blink: Pick<Blink, "trees">): boolean =>
  blink.trees === undefined || treePairs(ground, from, blink.trees).some((p) => p.out.some((t) => byTree(to, t)));

/** spells/spell-descriptions/dimension-door: "Range: 500 feet". "It can be a place you can see, one you can visualize, or one you can describe by stating distance and direction". */
export const DOOR = "Dimension Door";
const DOOR_FEET = 500;
export const DOOR_KEEPS = "Its caster appears up to 500 feet away, at a place they need not see: on a map, press the square after the casting. Name one willing person within 5 feet to take them along, or nobody to go alone.";

/** How far a jump in a blink goes, where its own words say. spells/spell-descriptions/misty-step: "you teleport up to 30 feet to an unoccupied space you can see". */
const BLINK_FEET = 30;

/** Reads the lines of a fight one after another. `now` is the board after those read so far, or null without one. */
export function boardReader(): { take: (line: BoardLine) => void; now: () => Board | null } {
  let board: Board | null = null;
  // Whoever is inside somebody, and how large they are. It is read beside the board, since a fight can be put on a map later.
  let inside = new Map<number, { by: number; size: Stand["size"]; open: boolean; has?: true }>();
  /** Whoever no line has given a place to comes out on the nearest free square. */
  const out = (personId: number): void => {
    const was = inside.get(personId);
    inside.delete(personId);
    const by = was && board?.stands.find((s) => s.personId === was.by);
    const at = was && by && board && freeNear(board.ground, by, was.size, board.stands, (s) => squaresApart({ ...s, size: was.size }, by) === 1);
    if (board && was && by && !board.stands.some((s) => s.personId === personId)) board.stands = [...board.stands, { personId, x: (at ?? by).x, y: (at ?? by).y, size: was.size }];
  };
  const reads = (line: BoardLine): void => {
    const frees = (x: { what?: string; personId: number }): boolean => !inside.get(x.personId)?.has && (x.what === undefined || (inside.get(x.personId)?.open ? x.what === "swept" || x.what === "grappled" : x.what === "swallowed"));
    for (const x of line.lifts ?? []) if (inside.has(x.personId) && frees(x) && (x.by === undefined || x.by === inside.get(x.personId)!.by)) out(x.personId);
    // Whoever has a body is out of it as that body is its own again: "the ghost appears in an unoccupied space within 5 feet of the target".
    for (const x of line.lifts ?? []) if (x.what === undefined || x.what === "possessed") for (const [id, { by, has }] of [...inside]) if (has && by === x.personId && (x.by === undefined || x.by === id)) out(id);
    for (const g of line.gives ?? []) {
      if (g.what === "possessed") inside.set(g.by, { by: g.personId, size: board?.stands.find((s) => s.personId === g.by)?.size ?? inside.get(g.by)?.size ?? "medium", open: true, has: true });
      if (g.what !== "swallowed" && g.what !== "swept") continue;
      const size = board?.stands.find((s) => s.personId === g.personId)?.size ?? inside.get(g.personId)?.size ?? "medium";
      inside.set(g.personId, { by: g.by, size, open: g.what === "swept" });
    }
    if (!board) return;
    board.stands = board.stands.filter((s) => !inside.has(s.personId));
    const { stands } = board;
    board.inside = [...inside].flatMap(([personId, { by, size, open, has }]) => stands.filter((s) => s.personId === by).map((s) => ({ personId, x: s.x, y: s.y, size, by, ...(open ? { open: s.size } : {}), ...(has ? { has } : {}) })));
    if (board.inside.length === 0) delete board.inside;
  };
  return {
    now: () => board,
    take(line) {
      const f = line.fight;
      if (f?.type === "start" || f?.type === "end") {
        board = null;
        inside = new Map();
      }
      places(line);
      reads(line);
    },
  };
  function places(line: BoardLine): void {
    const f = line.fight;
    if (line.board?.ground === null) board = null;
    if (line.board?.ground) board = { ground: line.board.ground, stands: [], blinks: new Map() };
    if (!board) return;
    if (line.board?.light) board.ground = { ...board.ground, light: line.board.light };
    if (f?.type === "turn" || f?.type === "leave") {
      // Whoever was gone from inside somebody in a blink and never said where to.
      for (const id of [...board.blinks.keys()]) if (inside.has(id)) out(id);
      board.blinks = new Map();
    }
    if (f?.type === "leave") {
      inside.delete(f.personId);
      for (const [id, { by }] of [...inside]) if (by === f.personId) out(id);
    }
    if (f?.type === "leave") board.stands = board.stands.filter((s) => s.personId !== f.personId);
    const jumps = line.legend?.lands !== undefined ? line.legend.personId : line.cast && !line.cast.fizzled && blinksWith(line.cast.spell ?? "") ? line.cast.personId : line.use?.action === "clouds-jaunt" || line.use?.jump ? line.use.personId : (line.away ?? []).find((a) => a.near === undefined && a.after === undefined && a.along === undefined && a.personId === byOf(line))?.personId;
    const brings = (line.away ?? []).find((a) => a.along !== undefined && a.along === jumps)?.personId;
    if (jumps !== undefined) board.blinks.set(jumps, line.cast?.spell === DOOR ? { feet: DOOR_FEET, unseen: true, ...(brings !== undefined ? { brings } : {}) } : line.legend?.lands !== undefined ? { feet: line.legend.lands } : (line.use?.jump ?? { feet: BLINK_FEET }));
    for (const s of line.board?.stands ?? []) {
      board.stands = [...board.stands.filter((x) => x.personId !== s.personId), s];
      if (line.board?.ground) {
        const was = inside.get(s.personId);
        if (was) was.size = s.size;
        continue;
      }
      board.blinks.delete(s.personId);
      inside.delete(s.personId);
    }
  }
}

export function boardOf(lines: readonly (BoardLine | null)[]): Board | null {
  const reader = boardReader();
  for (const l of lines) if (l) reader.take(l);
  return reader.now();
}

/** What of the map somebody who is inside another takes up: as much as that one, where others get at them as at it. */
const reachedAt = ({ personId, x, y, size, open }: Inside): Stand => ({ personId, x, y, size: open ?? size });
/** Where somebody stands, and for whoever has been swallowed where the one that did it does. */
export const standOf = (board: Pick<Board, "stands" | "inside">, personId: number): Stand | undefined => board.stands.find((s) => s.personId === personId) ?? board.inside?.filter((s) => s.personId === personId).map(reachedAt)[0];
/** Everybody on the map, whoever is inside another among them. */
export const bodiesOf = (board: Pick<Board, "stands" | "inside">): Stand[] => [...board.stands, ...(board.inside ?? []).map(reachedAt)];
/** Who swallowed somebody, or nothing. */
export const insideOf = (board: Board, personId: number): number | undefined => board.inside?.find((s) => s.personId === personId && !s.open)?.by;

/** Who of the other side stands within 5 feet of whom, both ways round: what a fight without a map reads from its blows (rulebook-tell.ts). */
export function besideOf(board: Board, fighters: FightState["fighters"]): Map<number, Set<number>> {
  const near = new Map<number, Set<number>>();
  for (const f of fighters) {
    const me = standOf(board, f.personId);
    if (!me) continue;
    const mine = insideOf(board, f.personId);
    near.set(f.personId, new Set(fighters.filter((o) => o.side !== f.side).flatMap((o) => {
      const theirs = insideOf(board, o.personId);
      // Whoever is inside somebody is beside that one, and beside whoever else is in there.
      if (mine !== theirs) return mine === o.personId || theirs === f.personId ? [o.personId] : [];
      const at = standOf(board, o.personId);
      return at && squaresApart(me, at) <= 1 ? [o.personId] : [];
    })));
  }
  return near;
}

// ---- moved by somebody else -------------------------------------------------------------------

/** equipment/weapons/mastery-properties/push: "you can push the creature up to 10 feet straight away from yourself". It stands for a shove whose own words the app keeps no number of as well. */
const PUSH_FEET = 10;

/** Whose doing a line is. */
const byOf = (line: BoardLine): number | undefined => line.attack?.personId ?? line.cast?.personId ?? line.use?.personId;

/**
 * Where a line leaves those it shoves or draws near, and what clings to one of them, by `clingers`, which goes along
 * (docs/rulebook.md R222). Empty when it moves nobody, or the fight is on no map.
 */
export function shovedBy(board: Board | null, line: BoardLine, clingers: (personId: number) => readonly number[] = () => []): Stand[] {
  if (!board) return [];
  const by = byOf(line);
  const moves: Apart[] = [...(line.attack?.mastery?.name === "Push" && line.attack.targetId !== undefined ? [{ personId: line.attack.targetId, feet: PUSH_FEET }] : []), ...(line.away ?? [])];
  let stands = board.stands;
  const out = new Map<number, Stand>();
  for (const a of moves) {
    const me = stands.find((s) => s.personId === a.personId);
    const from = stands.find((s) => s.personId === (a.by ?? by));
    if (!me || a.along !== undefined) continue;
    const others = stands.filter((s) => s.personId !== me.personId);
    let to: Square | undefined;
    const goal = others.find((s) => s.personId === (a.near ?? a.after));
    // So many feet straight toward somebody, and no farther than beside them.
    if (goal && a.near !== undefined && a.feet !== undefined) to = drawnTo(board.ground, me, goal, others, a.feet);
    else if (goal && a.near !== undefined) to = squaresApart(me, goal) <= 1 ? me : freeNear(board.ground, me, me.size, others, (s) => squaresApart({ ...s, size: me.size }, goal) === 1);
    // Straight after somebody: the free square nearest to them that the feet get to.
    else if (goal) to = freeNear(board.ground, goal, me.size, others, (s) => feetApart(me, { ...s, size: me.size }) <= (a.feet ?? 0));
    else if (from && from.personId !== me.personId) to = drivenFrom(board.ground, me, from, others, a.feet ?? PUSH_FEET);
    if (!to || sameSquare(to, me)) continue;
    const stand = { personId: me.personId, x: to.x, y: to.y, size: me.size };
    out.set(me.personId, stand);
    stands = [...others, stand];
    for (const id of clingers(me.personId)) {
      const c = stands.find((s) => s.personId === id);
      const rest = stands.filter((s) => s.personId !== id);
      const at = c && freeNear(board.ground, { x: c.x + to.x - me.x, y: c.y + to.y - me.y }, c.size, rest, (s) => squaresApart({ ...s, size: c.size }, stand) === 1);
      if (!c || !at) continue;
      out.set(id, { personId: id, x: at.x, y: at.y, size: c.size });
      stands = [...rest, out.get(id)!];
    }
  }
  return [...out.values()];
}

// ---- a blow or a shot ---------------------------------------------------------------------------

/** The two ranges of an attack, in feet, from how its sheet says them: "range 80/320 ft.". One number is both. Null where it says none. */
export function rangeOf(span: string): { normal: number; long: number } | null {
  const said = /range\s+(\d+)(?:\s*\/\s*(\d+))?/i.exec(span);
  return said ? { normal: Number(said[1]), long: Number(said[2] ?? said[1]) } : null;
}

export interface Aim {
  /** Why it cannot be struck from there, in words. Empty when it can. */
  problem: string;
  feet: number;
  /** They stand within 5 feet of each other. */
  close: boolean;
  longRange: boolean;
  cover: Cover;
  /** Why the water they strike from gives the roll Disadvantage (rulebook-water.ts; docs/rulebook.md R284). Left out where it does not. */
  drags?: string;
}

/** What the map says of an attack from one place at another. `bodies`: everyone else who could stand in the way. */
export function aimAt(ground: Ground, from: Swimmer, to: Stand, attack: Armed, how: "melee" | "ranged", bodies: readonly Stand[], names: { target: string }, gap = 0): Aim {
  // How much higher one of them is than the other counts as far as the squares between them do (rulebook-aloft.ts).
  const flat = feetApart(from, to);
  const feet = Math.max(flat, gap);
  const cover = coverOf(ground, from, to, bodies.filter((b) => b.personId !== from.personId && b.personId !== to.personId));
  const range = how === "ranged" ? rangeOf(attack.span) : null;
  const most = how === "melee" ? reachFeet(attack.span) : (range?.long ?? Number.POSITIVE_INFINITY);
  const problem =
    feet > most
      ? how === "melee" && flat <= most
        ? `${names.target} is ${gap} feet higher or lower, and this strikes ${most} feet far. A blow can be got ready for when they come within reach.`
        : how === "melee"
        ? `${names.target} is ${feet} feet away, and this strikes ${most} feet far. Walk up first.`
        : `${names.target} is ${feet} feet away, and this reaches ${most} feet at the most.`
      : cover === "total"
        ? `${names.target} is behind Total Cover, and cannot be aimed at from there.`
        : range
          ? shortWhy(ground, from, attack, range.normal, feet, names.target)
          : "";
  const drags = dragsWhy(ground, from, attack, how);
  return { problem, feet, close: feet <= SQUARE_FEET, longRange: range !== null && feet > range.normal, cover, ...(drags ? { drags } : {}) };
}

// ---- a walk ---------------------------------------------------------------------------------------

/**
 * Why a spell cannot be cast at somebody from where its caster stands, or nothing. spells/casting-spells/range: "A
 * spell's range indicates how far from the spellcaster the spell's effect can originate". spells/casting-spells/effects/targets:
 * "To target something with a spell, a caster must have a clear path to it, so it can't be behind Total Cover."
 * `area`: how far the spell's own area reaches from where it begins. Where that is nobody has said yet, so whoever
 * the area could catch from a point within range is taken to be in it.
 */
export function castWhy(ground: Ground, from: Stand, to: Stand, range: string, area: number, name: string, gap = 0): string {
  if (from.personId === to.personId) return "";
  const feet = Math.max(feetApart(from, to), gap);
  const reach = spellFeet(range);
  const most = reach !== null ? reach + area : /^self/i.test(range) && area > 0 ? area : Number.POSITIVE_INFINITY;
  if (feet > most) return `${name} is ${feet} feet away, and this spell reaches ${most} feet${area > 0 && reach !== null ? " with its area" : ""}. Walk nearer first.`;
  if (area === 0 && reach !== null && coverOf(ground, from, to) === "total") return `${name} is behind Total Cover, and a spell needs a clear path.`;
  return "";
}

/** What somebody can do with their feet now, as the server worked it out for the screen (src/server/rulebook/board.ts). */
export interface WalkView {
  personId: number;
  walker: Walker;
  others: Other[];
  /** Feet they have left, and how many they would have with the Dash action. */
  feet: number;
  dashed: number;
  /** What the Dash or the Disengage action would take now. Empty when they can take neither. */
  hurry: Cost[];
  /**
   * Their Bonus Action takes the Dash action, and nothing else of those two (Expeditious Retreat: "until the spell
   * ends, you can take that action again as a Bonus Action"). Left out when it is gone, or is in `hurry` already.
   */
  sprint?: true;
  /** The same for the Disengage action alone: a goblin's Nimble Escape (docs/rulebook.md R227). */
  slinks?: true;
  /** Who would strike at them as they leave their reach, and how far that is. */
  strikers: (Stand & { reach: number })[];
  /** The first so many feet of their way give nobody an opening: a Champion's step, a Weretiger's prowl (docs/rulebook.md R257). */
  slip?: number;
  /** Whoever's space or line counts in the way of a shot: everyone who is not dead. */
  bodies: Stand[];
  /** Why they cannot walk at all. */
  cannot: string;
  /** The areas of spells that stay, as they meet them. */
  areas: AreaMet[];
  /** How many feet away they may appear, after a jump in a blink. */
  blink?: Blink;
  /** How high up they are, and how many feet they have to go up or come down with. Left out for whoever does not fly. */
  wings?: Wings;
  /**
   * For whoever has a Swim Speed that is another than their Speed, on a ground with deep water: the feet they have left on
   * land and in the water, each as they are and with the Dash action (docs/rulebook.md R284). `feet` and `dashed` are the larger.
   */
  gaits?: { land: readonly [number, number]; water: readonly [number, number] };
}

export interface Wings {
  height: number;
  feet: number;
}

/**
 * How high somebody who flies goes to get at another with so many feet of reach, by the fewest feet: no farther than
 * it takes. Null when they have not the feet for it, and nothing when they get at them from where they are.
 */
export function riseTo(wings: Wings, at: number, reach: number): { to: number; feet: number } | null | undefined {
  const far = Math.floor(reach / SQUARE_FEET) * SQUARE_FEET;
  if (Math.abs(wings.height - at) <= reach) return undefined;
  const to = wings.height < at ? at - far : at + far;
  const feet = Math.abs(to - wings.height);
  return feet > wings.feet ? null : { to, feet };
}

/** Whether a walk can take the Dash action now, beside the Disengage action where it slips away as well. */
export const canRun = (v: Pick<WalkView, "hurry" | "sprint" | "slinks">, slips: boolean): boolean => (v.sprint === true && !(slips && v.slinks)) || v.hurry.length > (slips && !v.slinks ? 1 : 0);
/** Whether a walk can take the Disengage action now. */
export const canSlip = (v: Pick<WalkView, "hurry" | "slinks">): boolean => v.slinks === true || v.hurry.length > 0;

/** Somebody of the player's side walks to a square. */
export interface WalkRequest {
  personId: number;
  to: Square;
  /** They take the Dash action for it. */
  dash?: boolean;
  /** They take the Disengage action first. */
  slips?: boolean;
  /** Where they stand after a jump in a blink, which takes no feet. */
  blink?: boolean;
}

/** What the fight screen draws of a map. */
export interface MapView {
  ground: Ground;
  stands: Stand[];
  /** Whoever has been swallowed, where the one that did it stands. */
  inside?: Inside[];
  /** For whoever acts now on the player's side, their companion among them. */
  walks: WalkView[];
  /** The areas of spells that stay. */
  zones: AreaView[];
  /** How many feet up in the air somebody is, for whoever is. */
  heights?: Record<number, number>;
  /** How light it is (docs/rulebook.md R244). Left out where the app keeps no light. */
  light?: LightView;
  /** The weapons somebody let go of, and where each lies (docs/rulebook.md R280). */
  fallen?: { x: number; y: number; who: string; name: string }[];
}

export interface Way {
  to: Square;
  path: Square[];
  feet: number;
  /** Whose reach it leaves, and at which step. */
  past: { personId: number; step: number }[];
  /** The areas it goes into that ask something of whoever comes in, and at which step. */
  into: { by: number; source: string; step: number }[];
  /**
   * The steps of it that are travelled in an area that hurts for it (Spike Growth, docs/rulebook.md R136): one for
   * every square of such an area it comes onto, whether from outside it or from another square of it.
   */
  hurts: { by: number; source: string; step: number }[];
  /** How high they are to be when they get there, on wings of their own or a spell's, and the feet that takes besides (docs/rulebook.md R236). */
  rise?: { to: number; feet: number };
}

type Walks = Pick<WalkView, "walker" | "others" | "strikers"> & Partial<Pick<WalkView, "areas" | "feet" | "slip" | "gaits">>;

/** The squares in reach: by a way that goes into no area, through none that hurts and gives nobody an opening, by one that gives nobody an opening, and at all. */
export interface Ways {
  clean: Map<string, Step>;
  safe: Map<string, Step>;
  any: Map<string, Step>;
}

/**
 * Every square in reach with so many feet, in the three ways there are. Where an area halves the Speed of whoever is in
 * it (Spirit Guardians), nobody goes farther in it than that leaves them.
 */
export function waysOf(ground: Ground, w: Walks, feet: number): Ways {
  const areas = (w.areas ?? []).map((a) => ({ ...a, in: new Set(a.squares) }));
  const walked = walkedGround(ground, areas);
  const on = (s: Square): Stand => ({ personId: w.walker.personId, size: w.walker.size, x: s.x, y: s.y });
  // With the Dash action the Speed that was halved counts a second time.
  const slows = areas.filter((a) => a.slows > 0).map((a) => ({ in: a.in, most: feet - a.slows * (feet > (w.feet ?? feet) ? 2 : 1) }));
  // rules-glossary/rules-definitions/speed: "Whenever you switch, subtract the distance already moved from the new speed."
  const n = feet > (w.feet ?? feet) ? 1 : 0;
  const over = (to: Square, spent: number): boolean => w.gaits !== undefined && spent > w.gaits[squaresOf(to, w.walker.size).some((s) => deepAt(ground, s)) ? "water" : "land"][n];
  const slowed = (to: Square, spent: number): boolean => over(to, spent) || slows.some((a) => spent > a.most && isIn(a.in, on(to)));
  const asks = areas.filter((a) => a.asks);
  // spells/spell-descriptions/spike-growth: "When a creature moves into or within the area". Every step onto a square
  // of it counts, so the way that is taken first goes onto none.
  const hurts = areas.filter((a) => a.hurts || a.shun);
  const enters = (from: Square, to: Square): boolean => asks.some((a) => isIn(a.in, on(to)) && !isIn(a.in, on(from))) || hurts.some((a) => isIn(a.in, on(to)));
  const opens = (from: Square, to: Square, spent: number): boolean => spent > (w.slip ?? 0) && leavesReach({ ...w.walker, ...from }, [to], w.strikers).length > 0;
  const any = reachOf(walked, w.walker, w.others, feet, slows.length > 0 || w.gaits ? (_, to, spent) => slowed(to, spent) : undefined);
  const safe = w.strikers.length === 0 ? any : reachOf(walked, w.walker, w.others, feet, (from, to, spent) => opens(from, to, spent) || slowed(to, spent));
  const clean = asks.length + hurts.length === 0 ? safe : reachOf(walked, w.walker, w.others, feet, (from, to, spent) => enters(from, to) || (w.strikers.length > 0 && opens(from, to, spent)) || slowed(to, spent));
  return { clean, safe, any };
}

/** Which areas a way goes into, and at which step. */
export function entersOf(w: Walks, path: readonly Square[]): Way["into"] {
  const on = (s: Square): Stand => ({ personId: w.walker.personId, size: w.walker.size, x: s.x, y: s.y });
  return (w.areas ?? [])
    .filter((a) => a.asks)
    .flatMap((a) => {
      const squares = new Set(a.squares);
      return path.flatMap((to, step) => (isIn(squares, on(to)) && !isIn(squares, on(path[step - 1] ?? w.walker)) ? [{ by: a.by, source: a.source, step }] : []));
    });
}

/** The way to a square: into no area and past nobody who strikes where the feet allow it, and otherwise the shortest. Null where they cannot get there. */
export function wayTo(ways: Ways, w: Walks, to: Square): Way | null {
  for (const reach of [ways.clean, ways.safe, ways.any]) {
    const path = pathTo(reach, to);
    if (path && path.length > 0) return { to, path, feet: reach.get(`${to.x},${to.y}`)!.feet, past: leavesReach(w.walker, path, w.strikers, (n) => reach.get(`${path[n]!.x},${path[n]!.y}`)!.feet > (w.slip ?? 0)), into: entersOf(w, path), hurts: hurtsOf(w, path) };
  }
  return null;
}

/** Which steps of a way are travelled in an area that hurts for it: every one that comes onto a square of such an area. */
export function hurtsOf(w: Walks, path: readonly Square[]): Way["hurts"] {
  const on = (s: Square): Stand => ({ personId: w.walker.personId, size: w.walker.size, x: s.x, y: s.y });
  return (w.areas ?? [])
    .filter((a) => a.hurts)
    .flatMap((a) => {
      const squares = new Set(a.squares);
      return path.flatMap((to, step) => (isIn(squares, on(to)) ? [{ by: a.by, source: a.source, step }] : []));
    })
    .sort((a, b) => a.step - b.step);
}

/** What a way's squares in such areas cost, in the screen's words: the dice, the kind of damage, how many times and where. Empty when it goes through none. */
export function hurtsSays(areas: readonly AreaMet[] | undefined, hurts: Way["hurts"]): string {
  const said: string[] = [];
  for (const a of areas ?? []) {
    const times = hurts.filter((h) => h.by === a.by && h.source === a.source).length;
    if (a.hurts && times > 0) said.push(`${a.hurts.count}d${a.hurts.sides} ${a.hurts.kind} damage ${times === 1 ? "once" : times === 2 ? "twice" : `${times} times`} in ${areaOf(a.source)}`);
  }
  return said.join(", and ");
}

/** The most the areas on a way can do to whoever walks it: every die at its highest. */
export const worstOn = (w: Walks, hurts: Way["hurts"]): number =>
  hurts.reduce((most, h) => {
    const deals = (w.areas ?? []).find((a) => a.by === h.by && a.source === h.source)?.hurts;
    return most + (deals ? deals.count * deals.sides : 0);
  }, 0);

/**
 * The best place to strike at somebody from. `good`: what a place is worth less by, in feet, or null where nothing can
 * be done from it. The place they stand on counts as one that costs nothing.
 */
export function bestSpot(ways: Ways, w: Walks, good: (at: Stand) => number | null, risky = true): Way | null {
  let best: { step: Step; worth: number } | undefined;
  for (const reach of risky ? [ways.clean, ways.safe, ways.any] : [ways.clean, ways.safe]) {
    if (best) break;
    for (const step of reach.values()) {
      // Nobody ends up inside a wall unless somebody puts them there on purpose.
      if (step.taken || step.inside || (best && step.feet >= best.worth)) continue;
      const less = good({ personId: w.walker.personId, size: w.walker.size, x: step.x, y: step.y });
      if (less === null || (best && step.feet + less >= best.worth)) continue;
      best = { step, worth: step.feet + less };
    }
  }
  if (!best) return null;
  const to = { x: best.step.x, y: best.step.y };
  return best.step.from === null ? { to, path: [], feet: 0, past: [], into: [], hurts: [] } : wayTo(ways, w, to);
}

/** Straight at somebody, until they stand beside them or so many feet are gone. Null where not one step goes that way. */
export function straightWay(ground: Ground, w: Walks, target: Stand, feet: number): Way | null {
  const walked = walkedGround(ground, w.areas ?? []);
  const line = straightTo(w.walker, target);
  let best: { path: Square[]; feet: number } | null = null;
  for (let n = 1; n <= line.length; n++) {
    const path = line.slice(0, n);
    if (squaresApart({ ...w.walker, ...(path.at(-2) ?? w.walker) }, target) <= 1) break;
    const each = costOf(walked, w.walker, w.others, path);
    // Past a friend, and not onto them: the line goes on, and only they are no place to stop.
    if (!each) {
      if (costOf(walked, w.walker, w.others.filter((o) => passes(w.walker, o) === false), path)) continue;
      break;
    }
    const cost = each.reduce((a, b) => a + b, 0);
    if (cost > feet) break;
    best = { path, feet: cost };
  }
  return best && { to: best.path.at(-1)!, ...best, past: leavesReach(w.walker, best.path, w.strikers), into: entersOf(w, best.path), hurts: hurtsOf(w, best.path) };
}

/**
 * One jump to a square, which takes no feet of its own (docs/rulebook.md R229). Whoever's reach it goes out of strikes
 * as they spring, and only the square they land on counts for the areas of spells.
 */
export function leapTo(w: Walks, to: Square): Way {
  const past = leavesReach(w.walker, straightTo(w.walker, to), w.strikers).map((p) => ({ ...p, step: 0 }));
  return { to, path: [to], feet: 0, past, into: entersOf(w, [to]), hurts: hurtsOf(w, [to]) };
}

/** How somebody could strike at another from the map as it stands. */
export interface StrikePlan {
  /** Why they cannot this turn. Empty when they can. */
  problem: string;
  /** Where they walk first. Null when they strike from where they stand. */
  way: Way | null;
  aim: Aim;
  /** Somebody who fights them is within 5 feet of where they shoot from. */
  crowded: boolean;
  /** What the way there costs in an area that hurts whoever travels in it (docs/rulebook.md R136). Left out when it goes through none. */
  hurt?: string;
}

/** What a place is worth less by when something stands between them, in feet of walking. */
const HALF_HIDDEN = 10;

/**
 * A blow or a shot at somebody, as the screen offers it: from where they stand if that will do, and a blow otherwise
 * from the nearest place their feet get them to. A shot is taken from where they stand: where else to shoot from is
 * theirs to choose. `foes`: who is on the other side.
 */
export function strikePlan(ground: Ground, w: WalkView, ways: Ways, target: Stand, attack: Armed, how: "melee" | "ranged", foes: ReadonlySet<number>, names: { target: string }, gap = 0): StrikePlan {
  const from = (at: Stand): Aim => aimAt(ground, { ...at, ...(w.walker.dry ? { dry: true as const } : {}), ...(w.walker.swims ? { swims: true as const } : {}) }, target, attack, how, w.bodies, names, gap);
  const crowded = how === "ranged" && w.others.some((o) => foes.has(o.personId) && !o.helpless && squaresApart(w.walker, o) <= 1);
  const here = from(w.walker);
  if (!here.problem) return { problem: "", way: null, aim: here, crowded };
  const way = how === "melee" && !w.cannot ? bestSpot(ways, w, (at) => ((aim) => (aim.problem ? null : aim.cover === "none" ? 0 : HALF_HIDDEN))(from(at))) : null;
  if (way) return { problem: "", way, aim: from({ ...w.walker, ...way.to }), crowded, ...(way.hurts.length > 0 ? { hurt: hurtsSays(w.areas, way.hurts) } : {}) };
  return { problem: how === "melee" && here.feet > SQUARE_FEET ? `${names.target} is ${here.feet} feet away, too far to walk up to with ${w.feet} feet left.` : here.problem, way: null, aim: here, crowded };
}

/** Who moved last, and the squares they came by, with where they came from: for the screen to show the way somebody took. */
export function lastMoved(lines: readonly ((BoardLine & { tell?: { moved?: { personId: number; path?: readonly Square[] } } }) | null)[]): Square[][] {
  const reader = boardReader();
  let out: Square[][] = [];
  for (const l of lines) {
    if (!l) continue;
    // Where they stood before this line: taking it in moves them.
    const was = [...(reader.now()?.stands ?? [])];
    reader.take(l);
    if (l.board?.ground !== undefined || !l.board?.stands?.length) {
      if (l.board?.ground !== undefined) out = [];
      continue;
    }
    out = l.board.stands.flatMap((s) => {
      const from = was.find((x) => x.personId === s.personId);
      const path = l.tell?.moved?.personId === s.personId && l.tell.moved.path?.length ? l.tell.moved.path : [{ x: s.x, y: s.y }];
      const half = (wideOf(s.size) - 1) / 2;
      return from ? [[from, ...path].map((p) => ({ x: p.x + half, y: p.y + half }))] : [];
    });
  }
  return out;
}

/**
 * How many feet somebody came straight at somebody else right before now, for what "moved 20+ feet straight toward it
 * immediately before the hit" asks for (docs/rulebook.md R218). Each step of it took them 5 feet nearer, with no way
 * round, and nothing else they did came between it and now. Nothing where no fight is on a map, which alone can say.
 */
export function ranAt(lines: readonly ((BoardLine & { tell?: { moved?: { personId: number; path?: readonly Square[] } } }) | null)[], personId: number, targetId: number): number | undefined {
  const reader = boardReader();
  let way: Square[] = [];
  for (const l of lines) {
    if (!l) continue;
    // Where they stood before this line: taking it in moves them.
    const from = reader.now()?.stands.find((s) => s.personId === personId);
    reader.take(l);
    const moved = l.tell?.moved?.personId === personId ? l.tell.moved.path : undefined;
    if (l.fight || byOf(l) === personId) way = [];
    else if (moved?.length && from) way = [...(way.length > 0 ? way : [from]), ...moved];
    // Put somewhere else by what somebody did to them.
    else if (l.board?.stands?.some((s) => s.personId === personId)) way = [];
  }
  const board = reader.now();
  const [me, target] = board ? [standOf(board, personId), standOf(board, targetId)] : [];
  if (!me || !target) return undefined;
  const far = way.map((s) => squaresApart({ ...me, x: s.x, y: s.y }, target));
  let steps = 0;
  while (steps + 1 < far.length && far[far.length - 2 - steps] === far[far.length - 1 - steps]! + 1) steps += 1;
  return steps * SQUARE_FEET;
}

/** The line of a walk. `beside`: who of the other side they end beside. `feet`: what it cost them, where that is more than the way is long. */
export function walkWords(who: string, long: number, beside: readonly string[], how: { dash?: boolean; crawls?: boolean; /** On wings (docs/rulebook.md R236). */ flies?: boolean; /** Under water (docs/rulebook.md R284). */ swims?: boolean; drags?: readonly string[]; feet?: number; /** Into and out of which areas it takes them. */ ends?: readonly string[] } = {}): string {
  const list = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
  const goes = how.crawls ? "crawls" : how.flies ? "flies" : how.swims ? "swims" : how.dash ? "runs" : "walks";
  const cost = (how.feet ?? 0) > long ? ` (${how.feet} feet of movement)` : (how.flies || how.swims) && how.dash ? " at full speed" : "";
  return `${who} ${goes} ${long} feet${cost}${how.drags?.length ? `, dragging ${list(how.drags)} along` : ""}${how.ends?.length ? `, ${how.ends.join(" and ")}` : ""}${beside.length > 0 ? `, and stands beside ${list(beside)}` : ""}.`;
}

/** How far a spell's words let it reach, in feet: from "60 feet", "Touch", "Self", "1 mile". Null where nothing is counted ("Self", "Sight", "Unlimited"). */
export function spellFeet(range: string): number | null {
  const said = /(\d[\d,]*)\s*(feet|foot|miles?)/i.exec(range);
  if (said) return Number(said[1]!.replace(/,/g, "")) * (/mile/i.test(said[2]!) ? 5280 : 1);
  return /^touch/i.test(range.trim()) ? SQUARE_FEET : null;
}

/** The farthest a spell's area reaches from where it begins, in feet, from the spell's own words. 0 when it has none. */
export function areaFeet(text: string): number {
  let most = 0;
  for (const m of text.matchAll(/(\d+)-foot(?:-(?:radius|long|wide|high|deep|tall))?,?(?:\s+\d+-foot-(?:wide|high|tall))?\s+(?:Sphere|Cube|Cone|Line|Cylinder|Emanation|square)/gi)) most = Math.max(most, Number(m[1]));
  return most;
}
