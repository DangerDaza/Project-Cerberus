// Places inside places: a room in a hall, the hall in a city, and so on up to
// the world. What is worked out from that is here, and nothing is asked of the
// database.

import { PLACE_SIZES, type Place, type PlaceSize } from "../../shared/types.ts";

export type PlaceRow = Omit<Place, "size" | "inside" | "part" | "formerly"> & { size: string; formerly: string; found_in: string };

const MOST_NAMES = 20;

export function namesIn(kept: string): string[] {
  try {
    const v: unknown = JSON.parse(kept || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The readings a place was found in. Empty for one made or changed by hand, which always counts. */
export function runsIn(kept: string): number[] {
  return kept.split(",").filter(Boolean).map(Number);
}

/** The names a place had, once it is given another: without the one it has now, the latest last. */
export const renamed = (kept: string, was: string, now: string): string =>
  JSON.stringify([...namesIn(kept).filter((n) => n !== was), was].filter((n) => n.toLowerCase() !== now.toLowerCase()).slice(-MOST_NAMES));

export const sizeOf = (v: unknown): PlaceSize => PLACE_SIZES.find((s) => s === v) ?? "";
/** What can be inside what: nothing is inside something smaller than itself. */
export const SIZE_RANK: Record<PlaceSize, number> = { "": 0, site: 1, city: 2, region: 3, continent: 4 };
const WIDE: ReadonlySet<PlaceSize> = new Set<PlaceSize>(["region", "continent"]);

/** The place itself, then what it is in, then what that is in. Ends by itself should a file ever hold a ring. */
export function upFrom<T extends { id: number; inside: number | null }>(byId: ReadonlyMap<number, T>, id: number): T[] {
  const out: T[] = [];
  for (let p = byId.get(id); p && !out.includes(p); p = p.inside === null ? undefined : byId.get(p.inside)) out.push(p);
  return out;
}

/**
 * The neighbourhood of a place. Word goes round a city within hours, and never
 * round a whole region or a continent because of a link: so it is the city,
 * or the outermost place below a region, by the part of the world written on
 * it or by its name.
 */
function partOf(up: readonly Place[], holds: ReadonlySet<number>): string {
  const self = up[0]!;
  const city = up.find((p) => p.size === "city");
  if (city) return city.name;
  const wide = up.find((p) => WIDE.has(p.size));
  const top = up.filter((p) => !WIDE.has(p.size)).at(-1) ?? self;
  if (top.area) return top.area;
  return top !== self || top.size !== "" || holds.has(top.id) ? top.name : (wide?.name ?? "");
}

/** The places as they are handed out. One whose outer place was deleted lies in the world itself until that is put back. */
export function withInside(rows: readonly PlaceRow[], links: readonly { id: number; inside: number }[]): Place[] {
  const there = new Set(rows.map((r) => r.id));
  const inside = new Map(links.filter((l) => there.has(l.inside)).map((l) => [l.id, l.inside]));
  // A name another place has by now means that one.
  const taken = new Set(rows.map((r) => r.name.toLowerCase()));
  const places = rows.map((r): Place => ({ id: r.id, name: r.name, description: r.description, area: r.area, size: sizeOf(r.size), inside: inside.get(r.id) ?? null, part: "", formerly: namesIn(r.formerly).filter((n) => !taken.has(n.toLowerCase())) }));
  const byId = new Map(places.map((p) => [p.id, p]));
  const holds = new Set(inside.values());
  return places.map((p) => ({ ...p, part: partOf(upFrom(byId, p.id), holds) }));
}
