// How far what a class lets somebody do reaches, in a fight on a map (docs/rulebook.md R221). A spell is held to its
// range and a blow to its reach; this holds the rest to what the book says of them: Lay On Hands to a touch, a Bardic
// Inspiration to 60 feet, a Turn Undead to 30.
//
// Here is only what follows from how far apart people are. The distances themselves are read from the fight's map by
// src/server/rulebook/reaches.ts. Without a map, and for anybody who has no place on it, nothing is measured and the
// player says who is near enough, as before.

import type { Ask } from "./rulebook-classes.ts";
import type { Square } from "./rulebook-map.ts";
import type { SpellArea } from "./rulebook-zone.ts";

/** How far something reaches. */
export interface Reach {
  /** In feet from whoever does it, or from `from`. */
  feet: number;
  /** "Touch": they have to lay a hand on them. */
  touch?: true;
  /** Only somebody they can see. */
  sees?: true;
  /** An Emanation around them, which something solid stops. */
  around?: true;
  /** Only somebody in the same space as they are, where there is a map to tell (docs/rulebook.md R243). */
  space?: true;
  /** Somebody else it is measured from: who a Ranger's mark leaps from. */
  from?: number;
}

/** What the fight's map says to whoever is about to use something. */
export interface Reaches {
  /** Why somebody is out of reach, in words, or nothing. */
  far: (personId: number, reach: Reach) => string;
  /**
   * Who is caught by an area that is put where it catches everyone named: everybody in it, the named among them, and
   * never whoever it comes from. `problem`: no place of it catches them all. Null where there is no map to put it on.
   * `from`: a square they would do it from, where that is not the one they stand on.
   */
  caught: (area: SpellArea, most: number | null, named: readonly number[], from?: Square) => { ids: number[] } | { problem: string } | null;
}

type Person = { personId: number; name: string; dead: boolean };
type People = Extract<Ask, { kind: "target" | "targets" | "share" }>;

const aims = (a: Ask): a is People => a.kind === "target" || a.kind === "targets" || a.kind === "share";

/** "within 30 feet of them", "near enough to touch". */
const where = (r: Reach, who: string): string =>
  r.space ? "in the same space" : r.touch ? "near enough to touch" : `within ${r.feet} feet of ${r.from === undefined ? who : "the one they hit"}${r.sees ? " where they can see them" : ""}`;

/**
 * The questions of a use with nobody in them who is out of its reach. `beyond`: who was left out, for the screen to
 * say. `why`: set when nobody is left whom it could be used on, in the words that say so.
 */
export function inReach(asks: readonly Ask[], people: readonly Person[], me: { personId: number; who: string }, reach: Reach, far: Reaches["far"]): { asks: Ask[]; beyond: string[]; why: string } {
  const out = new Set<number>();
  let named = 0;
  let empty = 0;
  const kept = asks.map((a): Ask => {
    if (!aims(a)) return a;
    const own = a.kind === "share" || a.self === true;
    const asked = people.filter((p) => (a.only === undefined || a.only.includes(p.personId)) && (p.personId === me.personId ? own : a.kind !== "target" || a.others));
    const near = asked.filter((p) => p.personId === me.personId || far(p.personId, reach) === "");
    for (const p of asked) if (!near.includes(p) && !p.dead) out.add(p.personId);
    named += 1;
    if (near.length === 0 && asked.length > 0) empty += 1;
    if (near.length === asked.length) return a;
    const only = near.map((p) => p.personId);
    if (a.kind !== "target") return { ...a, only, ...(a.kind === "targets" && only.length === 0 ? { none: `Nobody is ${where(reach, me.who)}.` } : {}) };
    const { first, ...rest } = a;
    return { ...rest, only, ...(first !== undefined && only.includes(first) ? { first } : {}) };
  });
  const beyond = people.filter((p) => out.has(p.personId)).map((p) => p.name);
  return { asks: kept, beyond, why: named > 0 && empty === named ? `Nobody is ${where(reach, me.who)}.` : "" };
}

/** Everybody the answers of a form name. */
export const namedIn = (input: { target?: number; targets?: readonly number[]; share?: readonly { personId: number }[] }): number[] => [
  ...new Set([...(input.target === undefined ? [] : [input.target]), ...(input.targets ?? []), ...(input.share ?? []).map((x) => x.personId)]),
];

/**
 * How far something of a world's own subclass reaches, read from what its file says of it: "a creature within 30 feet",
 * "within 60 feet of them", "a creature they touch". A distance from somebody or something else ("within 5 feet of the
 * target") says nothing of how far off the first of them may be, so it is left alone. The farthest counts where it
 * says more than one. Undefined where it says none.
 */
export function reachSaid(says: string): Reach | undefined {
  const feet = [...says.matchAll(/\bwithin (\d{1,4}) feet(?: of (?:them(?:self|selves)?|you(?:rself)?)\b)?(?! of\b)/gi)].map((m) => Number(m[1]));
  if (feet.length > 0) return { feet: Math.max(...feet) };
  return /\b(?:creature|person|ally|someone|somebody|one)(?: whom?| that)? they (?:can )?touch\b/i.test(says) ? { feet: 5, touch: true } : undefined;
}
