// Monsters that go over people and take them in (docs/rulebook.md R235): a Gelatinous Cube's Engulf, and a Water
// Elemental's Whelm.
//
// Both catch whoever is in a space the monster goes into, so the action and the way it takes across the map are one
// thing. What an action says of it is read in rulebook-acts.ts with the words of this file. Whoever is inside the cube is
// out of everybody's reach like somebody who was swallowed (rulebook-swallow.ts), with a way out of their own and for a
// friend's hands; whoever the elemental has is held by a grip, in its space, where others get at them still.
//
// Pure. src/server/rulebook/acts.ts does it, and breakfree.ts gets people out.

import type { DamagePart } from "./rulebook-attack.ts";
import { entersOf, hurtsOf, type Way, type WalkView } from "./rulebook-board.ts";
import type { Given, GivenCondition } from "./rulebook-lasting.ts";
import { freeNear, keyOf, leavesReach, overlap, squaresApart, stepCost, type Ground, type Other, type Square, type Stand } from "./rulebook-map.ts";
import type { CreatureSize } from "./rulebook-play.ts";
import { walkedGround } from "./rulebook-zone.ts";

/** Whom it is for: whoever is in a space it goes into. */
export interface Over {
  is: "over";
  /**
   * "speed": as far as its Speed once more, with nobody getting an opening at it, and everybody on the way is caught.
   * "own": on what its turn has left of its own movement, and it catches whoever is in the space where it stops.
   * "through": as far as "speed", and it stops where nobody is, with everybody it ran over behind it (rulebook-trample.ts).
   * "leap": one jump of so many `feet`, which `costs` so many of its own, onto whoever is where it comes down.
   */
  moves: "speed" | "own" | "through" | "leap";
  /** How many Medium or smaller creatures it can have at a time. One Large creature is as many as that. */
  most: number;
  /** Over nobody larger than this, where the words say so. */
  size?: CreatureSize;
  feet?: number;
  costs?: number;
}

/** What being inside is, where it is no grip. */
export interface Engulfs {
  /** What getting out is rolled against, whoever tries it. */
  breaks: number;
  saps: DamagePart;
  what: GivenCondition[];
  /** What it does to whoever pulls somebody out of it. */
  stings: DamagePart;
}

/** What of a grip comes of being in the space of whoever has them. */
export interface Sweeps {
  /** What a friend's pull out of it is rolled against, where the words let one try. */
  breaks?: number;
  /** They cannot breathe there, unless they breathe water. */
  drowns?: true;
  /** "the Grappled target moves with it, costing it no extra movement" (a Shambling Mound's). */
  light?: true;
}

const DICE = "\\d+ \\((\\d+)d(\\d+)(?: \\+ (\\d+))?\\) (\\w+) damage";
const part = (m: RegExpExecArray, at: number): DamagePart => ({ count: Number(m[at]), sides: Number(m[at + 1]), plus: Number(m[at + 2] ?? 0), kind: m[at + 3] as DamagePart["kind"] });

/**
 * monsters-a-z/gelatinous-cube, its Engulf. How much it holds, and what a pull costs whoever makes it, are in its Ooze
 * Cube trait: "the cube can hold one Large creature or up to four Medium or Small creatures inside itself at a time", and
 * "the puller takes 10 (3d6) Acid damage."
 */
const ENGULFS = new RegExp(
  `^The ([\\w ]+?) moves up to its Speed without provoking Opportunity Attacks\\. The \\1 can move through the spaces of Large or smaller creatures if it has room inside itself to contain them \\(see the Ooze Cube trait\\)\\. Dexterity Saving Throw: DC (\\d+), each creature whose space the \\1 enters for the first time during this move\\. Failure: ${DICE}, and the target is engulfed\\. An engulfed target is suffocating, can't cast spells with a Verbal component, has the Restrained condition, and takes ${DICE} at the start of each of the \\1's turns\\. When the \\1 moves, the engulfed target moves with it\\. An engulfed target can try to escape by taking an action to make a DC (\\d+) Strength \\(Athletics\\) check\\. On a successful check, the target escapes and enters the nearest unoccupied space\\. Success: Half damage, and the target moves to an unoccupied space within 5 feet of the \\1\\. If there is no unoccupied space, the target fails the save instead\\.$`,
);
const CUBE = { most: 4, stings: { count: 3, sides: 6, plus: 0, kind: "Acid" as const } };

/** monsters-a-z/water-elemental, its Whelm. */
const WHELMS = new RegExp(
  `^Strength Saving Throw: DC (\\d+), each creature in the ([\\w ]+?)'s space\\. Failure: ${DICE}\\. If the target is a Large or smaller creature, it has the Grappled condition \\(escape DC (\\d+)\\)\\. Until the grapple ends, the target has the Restrained condition, is suffocating unless it can breathe water, and takes ${DICE} at the start of each of the \\2's turns\\. The \\2 can grapple one Large creature or up to (two) Medium or smaller creatures at a time with Whelm\\. As an action, a creature within 5 feet of the \\2 can pull a creature out of it by succeeding on a DC (\\d+) Strength \\(Athletics\\) check\\. Success: Half damage only\\.$`,
);

/** What one of the two says, or nothing for any other action. */
export function readOver(text: string): { dc: number; ability: "dex" | "str"; who: Over; damage: DamagePart[]; engulfs?: Engulfs; grip?: { escape: number; saps: DamagePart; what: GivenCondition[]; size: CreatureSize; sweeps: Sweeps } } | undefined {
  let m = ENGULFS.exec(text);
  if (m) return { ability: "dex", dc: Number(m[2]), who: { is: "over", moves: "speed", most: CUBE.most }, damage: [part(m, 3)], engulfs: { breaks: Number(m[11]), saps: part(m, 7), what: ["restrained"], stings: CUBE.stings } };
  m = WHELMS.exec(text);
  if (m) return { ability: "str", dc: Number(m[1]), who: { is: "over", moves: "own", most: 2 }, damage: [part(m, 3)], grip: { escape: Number(m[7]), what: ["restrained"], saps: part(m, 8), size: "large", sweeps: { breaks: Number(m[13]), drowns: true } } };
  return undefined;
}

// ---- how much room there is --------------------------------------------------------------------

/** How much of the room somebody takes, or null for whoever is too large to go in at all. */
export const bulk = (size: CreatureSize, most: number): number | null => (size === "huge" || size === "gargantuan" ? null : size === "large" ? most : 1);

// ---- the way it takes ----------------------------------------------------------------------------

export interface Swath {
  way: Way;
  /** Whoever it catches, in the order it comes to them. */
  caught: number[];
}

type Walks = Pick<WalkView, "walker" | "others" | "strikers"> & Partial<Pick<WalkView, "areas">>;

const AROUND: readonly Square[] = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => ({ x, y }))).filter((d) => d.x !== 0 || d.y !== 0);

/**
 * The ways it can go over somebody with so many feet, the shortest for everybody it catches and every place it stops.
 * Another creature's space is Difficult Terrain to it like to anybody: "Another creature's space is Difficult Terrain
 * for you unless that creature is Tiny or your ally." `room`: how much it can take in still. `from`: where it starts,
 * once it has walked there. `has`: whoever is in its space already, and is caught wherever it stops.
 */
export function swathsOf(ground: Ground, w: Walks, feet: number, over: Over, room: number, { from = w.walker, has = [] }: { from?: Square; has?: readonly number[] } = {}): Swath[] {
  const walked = walkedGround(ground, w.areas ?? []);
  const me = { ...w.walker, x: from.x, y: from.y };
  // Nobody keeps it out of their space by standing there, as an enemy would anybody else.
  // Whoever is up over its top is out of its way (docs/rulebook.md R236).
  const met: Other[] = w.others.filter((o) => !o.off).map((o) => ({ ...o, helpless: true }));
  const meets = (at: Square): Other[] => met.filter((o) => overlap({ ...me, ...at }, o));
  interface State { at: Square; feet: number; path: Square[]; caught: number[] }
  const open: State[] = [{ at: { x: me.x, y: me.y }, feet: 0, path: [], caught: [] }];
  const keyed = (s: State): string => `${keyOf(s.at)}/${[...s.caught].sort((a, b) => a - b).join(",")}`;
  const done = new Set<string>();
  const out: Swath[] = [];
  while (open.length > 0) {
    let i = 0;
    for (let n = 1; n < open.length; n++) if (open[n]!.feet < open[i]!.feet) i = n;
    const s = open.splice(i, 1)[0]!;
    if (done.has(keyed(s))) continue;
    done.add(keyed(s));
    const here = over.moves === "own" ? meets(s.at) : [];
    const caught = over.moves === "own" ? [...has, ...here.map((o) => o.personId)] : s.caught;
    // It stops in an enemy's space, and in no friend's.
    if (caught.length > 0 && !here.some((o) => o.ally)) {
      const way: Way = { to: s.at, path: s.path, feet: s.feet, past: over.moves === "own" ? leavesReach(me, s.path, w.strikers) : [], into: entersOf({ ...w, walker: me }, s.path), hurts: hurtsOf({ ...w, walker: me }, s.path) };
      out.push({ way, caught });
    }
    for (const d of AROUND) {
      const to = { x: s.at.x + d.x, y: s.at.y + d.y };
      const cost = stepCost(walked, me, met, s.at, to);
      if (cost === null || s.feet + cost > feet) continue;
      let now = s.caught;
      if (over.moves === "speed") {
        const fresh = meets(to).filter((o) => !s.caught.includes(o.personId));
        now = [...s.caught, ...fresh.map((o) => o.personId)];
        let full = 0;
        for (const id of now) full += bulk(met.find((o) => o.personId === id)!.size, over.most) ?? Number.POSITIVE_INFINITY;
        if (full > room) continue;
      }
      open.push({ at: to, feet: s.feet + cost, path: [...s.path, to], caught: now });
    }
  }
  return out;
}

/**
 * Where whoever it went over and did not take in stands then: "the target moves to an unoccupied space within 5 feet of
 * the cube", the nearest to where they were. Undefined where there is none: "the target fails the save instead."
 */
export const asideOf = (ground: Ground, over: Stand, who: Stand, others: readonly Stand[]): Square | undefined => freeNear(ground, who, who.size, [over, ...others], (s) => squaresApart({ ...s, size: who.size }, over) === 1);

// ---- what it leaves on them ------------------------------------------------------------------------

/** What being engulfed leaves on somebody: that they are inside, and everything that rides on it. `has`: what of its conditions, and `chokes`: that they need the air it keeps from them. */
export function engulfGives(base: Pick<Given, "personId" | "who" | "by" | "source">, e: Engulfs, has: readonly GivenCondition[], chokes: boolean): Given[] {
  const dice = (p: DamagePart) => ({ count: p.count, sides: p.sides, kind: p.kind as string, ...(p.plus ? { plus: p.plus } : {}) });
  const rides = { ...base, until: "fight" as const, upon: "swallowed" as const };
  return [
    { what: "swallowed", ...base, until: "fight", breaks: e.breaks, saps: dice(e.saps), stings: dice(e.stings) },
    ...has.map((what): Given => ({ what, ...rides })),
    { what: "hushed", ...rides },
    ...(chokes ? [{ what: "choking" as const, ...rides, amount: 0 }] : []),
  ];
}

/** Whether somebody is inside a thing that hands can get them out of, and not down its throat (rulebook-swallow.ts). */
export const engulfed = (g: Pick<Given, "what" | "breaks">): boolean => g.what === "swallowed" && g.breaks !== undefined;

/** What has somebody in the middle of it: inside it, or held in its space. */
export const inTheMiddle = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.personId === personId && (engulfed(g) || g.what === "swept"));

// ---- what is said ------------------------------------------------------------------------------------

export const engulfSays = (who: string, target: string, chokes: boolean): string => `${who} closes over ${target}, who hangs in it and can hardly move${chokes ? " or breathe" : ""}.`;
export const asideSays = (target: string): string => `${target} gets out of its way.`;
export const sweepSays = (who: string, target: string, chokes: boolean): string => `${who} sweeps ${target} up${chokes ? ", and there is no air in it" : ""}.`;
/** Somebody tries to get somebody, or themselves, out of it. */
export const outTries = (who: string, held: string, by: string): string => (who === held ? `${who} fights to get out of ${by}.` : `${who} reaches into ${by} to pull ${held} out.`);
export const outCame = (held: string, by: string, success: boolean): string => (success ? `${held} is out of it.` : `${by} keeps hold of ${held}.`);
export const stingWhy = (source: string, dice: readonly number[], sides: number): string => `${source}: ${dice.length}d${sides} to whoever reaches in, ${dice.join(" + ")}${dice.length > 1 ? ` = ${dice.reduce((a, b) => a + b, 0)}` : ""}.`;
