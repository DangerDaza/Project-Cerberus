// The maps a world has of its own, drawn by its player (docs/rulebook.md R133), and the strict reader every one of them
// goes through on its way in and out.

import type { ReadyGround } from "./rulebook-grounds.ts";
import { reaches } from "./rulebook-ground-make.ts";
import type { Square } from "./rulebook-map.ts";
import type { Side } from "./rulebook-fight.ts";

export interface OwnGround {
  /** "own-" and a number: what a fight's lines name it by. */
  id: string;
  name: string;
  rows: string[];
  begins: Record<Side, Square>;
  /** All of it is under water (docs/rulebook.md R284). */
  deep?: true;
}

export const OWN_GROUNDS_MOST = 40;
/** How many squares a side of one has, at the least and at the most. 30 squares are 150 feet. */
export const GROUND_LEAST = 6;
export const GROUND_MOST = 30;
const LETTERS = /^[.#To~wD]+$/;

/** One as it was sent or kept, or why it cannot be one. */
export function readOwnGround(raw: unknown): { ground: OwnGround; error?: undefined } | { ground?: undefined; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = typeof r.name === "string" ? r.name.trim().replace(/\s+/g, " ") : "";
  if (!name) return { error: "Give the map a name." };
  if (name.length > 60) return { error: "A map's name has 60 letters at the most." };
  const rows = Array.isArray(r.rows) && r.rows.every((x): x is string => typeof x === "string") ? r.rows : [];
  const [w, h] = [rows[0]?.length ?? 0, rows.length];
  if (Math.min(w, h) < GROUND_LEAST || Math.max(w, h) > GROUND_MOST || rows.some((x) => x.length !== w || !LETTERS.test(x))) return { error: `A map is from ${GROUND_LEAST} to ${GROUND_MOST} squares wide and as many high.` };
  const spot = (v: unknown): Square | null => {
    const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    return Number.isInteger(s.x) && Number.isInteger(s.y) && rows[s.y as number]?.[s.x as number] !== undefined ? { x: s.x as number, y: s.y as number } : null;
  };
  const sides = (r.begins && typeof r.begins === "object" ? r.begins : {}) as Record<string, unknown>;
  const [mine, theirs] = [spot(sides.with), spot(sides.against)];
  if (!mine || !theirs) return { error: "Say where each side begins." };
  if ([mine, theirs].some((s) => "#T".includes(rows[s.y]![s.x]!))) return { error: "Nobody can begin in a wall or a tree. Put the two sides on free squares." };
  if (mine.x === theirs.x && mine.y === theirs.y) return { error: "The two sides begin on the same square. Put them apart." };
  if (!reaches(rows, mine, theirs)) return { error: "There is no way from one side to the other. Leave a gap in the walls." };
  const id = typeof r.id === "string" && /^own-\d{1,6}$/.test(r.id) ? r.id : "";
  return { ground: { id, name, rows: [...rows], begins: { with: mine, against: theirs }, ...(r.deep === true ? { deep: true as const } : {}) } };
}

/** As a fight is put on it. */
export const asReady = (g: OwnGround): ReadyGround => ({ ...g, says: `A map of this world's own, ${g.rows[0]!.length} squares by ${g.rows.length}.`, words: /(?!)/ });
