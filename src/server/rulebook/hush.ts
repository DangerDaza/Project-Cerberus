// Who is in a Silence (docs/rulebook.md R268): spells/spell-descriptions/silence has somebody in it "while entirely inside
// it", so every square they fill is asked for, and not one of them as for other areas.
//
// Only a fight on a map says who stands where. Outside one it is the story that tells who is in earshot of whom.

import { laidSquares } from "../../shared/rulebook-zone.ts";
import type { Board } from "../../shared/rulebook-board.ts";
import { keyOf, squaresOf, type Stand } from "../../shared/rulebook-map.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { getSetting } from "./light.ts";
import { lastingNow } from "./stance.ts";

/** The one spell of the book that lets no sound be. */
const SILENCE = "Silence";
const NOBODY: ReadonlyMap<number, Given> = new Map();
const kept = new WeakMap<WorldDb, { at: number; storyId: number; hushed: ReadonlyMap<number, Given> }>();

/** Whether somebody there is entirely inside one of them. */
export const isHushed = (squares: ReadonlySet<string>, s: Stand): boolean => squaresOf(s, s.size).every((q) => squares.has(keyOf(q)));

/** The squares each Silence fills now. */
export const silences = (on: readonly Given[], board: Board): { given: Given; squares: ReadonlySet<string> }[] =>
  on.filter((g) => g.what === "lays" && g.source === SILENCE).map((given) => ({ given, squares: laidSquares(board, given) }));

/** Everybody entirely inside a Silence, each with the one they are in. It is kept until anything is written. */
export function silencedNow(world: WorldDb, storyId: number): ReadonlyMap<number, Given> {
  const at = world.db.version();
  const was = kept.get(world);
  if (was?.at === at && was.storyId === storyId) return was.hushed;
  const on = lastingNow(world, storyId);
  const board = on.some((g) => g.what === "lays" && g.source === SILENCE) && getSetting(world).mode === "full" ? boardNow(world, storyId) : null;
  let hushed = NOBODY;
  if (board) {
    const areas = silences(on, board);
    hushed = new Map(
      board.stands.flatMap((s): [number, Given][] => {
        const mine = areas.find((a) => isHushed(a.squares, s));
        return mine ? [[s.personId, mine.given]] : [];
      }),
    );
  }
  kept.set(world, { at, storyId, hushed });
  return hushed;
}
