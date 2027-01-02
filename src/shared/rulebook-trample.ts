// Monsters that go over people and leave them lying (docs/rulebook.md R242): a Centaur Trooper's Trampling Charge, and a
// Bulette's Deadly Leap.
//
// Like what goes over people to take them in (rulebook-engulf.ts), the way and the action are one thing, and the same
// code does both (src/server/rulebook/engulf.ts). What differs is where the way ends: the centaur runs on until it stands
// where nobody is, and the bulette comes down on top of them.
//
// Pure.

import type { DamagePart } from "./rulebook-attack.ts";
import { entersOf, hurtsOf, leapTo, type Way, type WalkView } from "./rulebook-board.ts";
import type { Over, Swath } from "./rulebook-engulf.ts";
import { coverOf, feetApart, fits, keyOf, overlap, squaresApart, SQUARE_FEET, stepCost, type Ground, type Other, type Square } from "./rulebook-map.ts";
import { CREATURE_SIZES, type CreatureSize } from "./rulebook-play.ts";
import { walkedGround } from "./rulebook-zone.ts";

// ---- what the book says ------------------------------------------------------------------------------

const SIZE = "Tiny|Small|Medium|Large|Huge|Gargantuan";
const DICE = "\\d+ \\((\\d+)d(\\d+)(?: \\+ (\\d+))?\\) (\\w+) damage";
const part = (m: RegExpExecArray, at: number): DamagePart => ({ count: Number(m[at]), sides: Number(m[at + 1]), plus: Number(m[at + 2] ?? 0), kind: m[at + 3] as DamagePart["kind"] });

/** monsters-a-z/centaur-trooper, its Trampling Charge. */
const TRAMPLES = new RegExp(
  `^The ([\\w ]+?) moves up to its Speed without provoking Opportunity Attacks and can move through the spaces of (${SIZE}) or smaller creatures\\. Each creature whose space the \\1 enters is targeted once by the following effect\\. Strength Saving Throw: DC (\\d+)\\. Failure: ${DICE}, and the target has the Prone condition\\.$`,
);

/** monsters-a-z/bulette, its Deadly Leap. */
const LANDS = new RegExp(
  `^The ([\\w ]+?) spends (\\d+) feet of movement to jump to a space within (\\d+) feet that contains one or more (${SIZE}) or smaller creatures\\. Dexterity Saving Throw: DC (\\d+), each creature in the \\1's destination space\\. Failure: ${DICE}, and the target has the Prone condition\\. Success: Half damage, and the target is pushed 5 feet straight away from the \\1\\.$`,
);

/** There is no telling how many it can go over: as many as there are. */
const ANY = 99;
const sized = (word: string): CreatureSize => word.toLowerCase() as CreatureSize;

/** What one of the two says, or nothing for any other action. */
export function readTrample(text: string): { dc: number; ability: "dex" | "str"; who: Over; damage: DamagePart[]; half: boolean; prone: Record<string, never> } | undefined {
  let m = TRAMPLES.exec(text);
  if (m) return { ability: "str", dc: Number(m[3]), who: { is: "over", moves: "through", most: ANY, size: sized(m[2]!) }, damage: [part(m, 4)], half: false, prone: {} };
  m = LANDS.exec(text);
  if (m) return { ability: "dex", dc: Number(m[5]), who: { is: "over", moves: "leap", most: ANY, size: sized(m[4]!), feet: Number(m[3]), costs: Number(m[2]) }, damage: [part(m, 6)], half: true, prone: {} };
  return undefined;
}

// ---- the way it takes --------------------------------------------------------------------------------

type Walks = Pick<WalkView, "walker" | "others" | "strikers"> & Partial<Pick<WalkView, "areas">>;

const AROUND: readonly Square[] = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => ({ x, y }))).filter((d) => d.x !== 0 || d.y !== 0);
const larger = (a: CreatureSize, b: CreatureSize): boolean => CREATURE_SIZES.indexOf(a) > CREATURE_SIZES.indexOf(b);

/** Whoever it can meet, each standing in nobody's way for it: whoever is up over its top is out of it (docs/rulebook.md R236). */
const meetable = (w: Walks): Other[] => w.others.filter((o) => !o.off).map((o) => ({ ...o, helpless: true }));
/** One swath for everybody it catches, and the shortest. */
function shortest(all: readonly Swath[]): Swath[] {
  const best = new Map<string, Swath>();
  for (const s of all) {
    const key = [...s.caught].sort((a, b) => a - b).join(",");
    if (!best.has(key) || best.get(key)!.way.feet > s.way.feet) best.set(key, s);
  }
  return [...best.values()];
}

/** So many steps from a square through another and on past it, or along the line to a place on the rim. */
function line(from: Square, by: Square, steps: number): Square[] {
  const [dx, dy] = [by.x - from.x, by.y - from.y];
  const long = Math.max(Math.abs(dx), Math.abs(dy));
  return long === 0 ? [] : Array.from({ length: steps }, (_, i) => ({ x: from.x + Math.round((dx * (i + 1)) / long), y: from.y + Math.round((dy * (i + 1)) / long) }));
}

/**
 * The ways it can run over people with so many feet, straight ahead: each goes on until it stands where nobody is.
 * `from`: where it starts, once it has walked there. `at`: only the lines through these places, and not every line
 * there is.
 */
export function runsOver(ground: Ground, w: Walks, feet: number, over: Over, { from = w.walker, at }: { from?: Square; at?: readonly Square[] } = {}): Swath[] {
  const walked = walkedGround(ground, w.areas ?? []);
  const me = { ...w.walker, x: from.x, y: from.y };
  const met = meetable(w);
  const steps = Math.floor(feet / SQUARE_FEET);
  const rim = at ?? Array.from({ length: 2 * steps + 1 }, (_, i) => i - steps).flatMap((i) => [{ x: me.x + i, y: me.y - steps }, { x: me.x + i, y: me.y + steps }, { x: me.x - steps, y: me.y + i }, { x: me.x + steps, y: me.y + i }]);
  const out: Swath[] = [];
  for (const by of rim) {
    const caught: number[] = [];
    let spent = 0;
    let was: Square = me;
    const path: Square[] = [];
    for (const to of line(me, by, steps)) {
      const cost = stepCost(walked, me, met, was, to);
      const on = met.filter((o) => overlap({ ...me, ...to }, o));
      if (cost === null || (spent += cost) > feet || on.some((o) => over.size && larger(o.size, over.size))) break;
      path.push(to);
      was = to;
      for (const o of on) if (!caught.includes(o.personId)) caught.push(o.personId);
      if (on.length === 0 && caught.length > 0) out.push(swath(w, me, [...path], spent, [...caught]));
    }
  }
  return shortest(out);
}

const swath = (w: Walks, me: Walks["walker"], path: Square[], feet: number, caught: number[]): Swath => ({
  way: { to: path.at(-1)!, path, feet, past: [], into: entersOf({ ...w, walker: me }, path), hurts: hurtsOf({ ...w, walker: me }, path) },
  caught,
});

/** The shortest way over all of these, round whatever is in between, for when no straight one does it. At most four of them. */
export function windsOver(ground: Ground, w: Walks, feet: number, over: Over, named: readonly number[], from: Square = w.walker): Swath | undefined {
  const walked = walkedGround(ground, w.areas ?? []);
  const me = { ...w.walker, x: from.x, y: from.y };
  const met = meetable(w);
  const goals = named.slice(0, 4);
  const all = (1 << goals.length) - 1;
  interface State { at: Square; feet: number; has: number; path: Square[] }
  // Steps cost 5 feet or a few times that, so what is open is kept by what it has cost, and the cheapest is taken first.
  const open = new Map<number, State[]>([[0, [{ at: { x: me.x, y: me.y }, feet: 0, has: 0, path: [] }]]]);
  const done = new Set<string>();
  for (let spent = 0; spent <= feet; spent += SQUARE_FEET) {
    const here = open.get(spent) ?? [];
    for (let i = 0; i < here.length; i++) {
      const s = here[i]!;
      const key = `${keyOf(s.at)}/${s.has}`;
      if (done.has(key)) continue;
      done.add(key);
      const on = met.filter((o) => overlap({ ...me, ...s.at }, o));
      if (s.has === all && on.length === 0) {
        const caught = s.path.flatMap((at) => met.filter((o) => overlap({ ...me, ...at }, o)).map((o) => o.personId));
        return swath(w, me, s.path, s.feet, [...new Set(caught)]);
      }
      for (const d of AROUND) {
        const to = { x: s.at.x + d.x, y: s.at.y + d.y };
        const cost = stepCost(walked, me, met, s.at, to);
        if (cost === null || s.feet + cost > feet) continue;
        const meets = met.filter((o) => overlap({ ...me, ...to }, o));
        if (meets.some((o) => over.size && larger(o.size, over.size))) continue;
        const has = goals.reduce((n, id, at) => (meets.some((o) => o.personId === id) ? n | (1 << at) : n), s.has);
        open.set(s.feet + cost, [...(open.get(s.feet + cost) ?? []), { at: to, feet: s.feet + cost, has, path: [...s.path, to] }]);
      }
    }
  }
  return undefined;
}

/** Everywhere it can come down on somebody in one jump, for so many feet of its own movement. */
export function landsOn(ground: Ground, w: Walks, feet: number, over: Over, from: Square = w.walker): Swath[] {
  const me = { ...w.walker, x: from.x, y: from.y };
  const costs = over.costs ?? 0;
  // Nobody springs from the ground they lie on (docs/rulebook.md R229).
  if (costs > feet || me.crawls) return [];
  const met = meetable(w);
  const far = Math.floor((over.feet ?? 0) / SQUARE_FEET) + 4;
  const out: Swath[] = [];
  for (let y = me.y - far; y <= me.y + far; y++) {
    for (let x = me.x - far; x <= me.x + far; x++) {
      const at = { ...me, x, y };
      const on = met.filter((o) => overlap(at, o));
      if (on.length === 0 || (x === me.x && y === me.y) || feetApart(me, at) > (over.feet ?? 0) || on.some((o) => over.size && larger(o.size, over.size))) continue;
      // rules-glossary/rules-definitions/frightened-condition: "You can't willingly move closer to the source of fear."
      if ((me.fears ?? []).some((f) => squaresApart(at, f) < squaresApart(me, f)) || !fits(ground, at, me.size) || coverOf(ground, me, at) === "total") continue;
      const way: Way = { ...leapTo({ ...w, walker: me }, { x, y }), feet: costs };
      out.push({ way, caught: on.map((o) => o.personId) });
    }
  }
  // Of two places over the same people, the one nearest to where it is: the jump itself costs the same.
  return shortest(out.sort((a, b) => squaresApart(me, { ...me, ...a.way.to }) - squaresApart(me, { ...me, ...b.way.to })));
}

// ---- what is said --------------------------------------------------------------------------------------

export const clearSays = (who: string, target: string): string => `${target} is thrown clear of ${who}.`;
