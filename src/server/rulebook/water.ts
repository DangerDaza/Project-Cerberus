// Who is in deep water on the map of a fight, whose breath runs out there, and whose fire the water puts out
// (src/shared/rulebook-water.ts; docs/rulebook.md R284).

import { heightOf } from "../../shared/rulebook-aloft.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import type { FightState } from "../../shared/rulebook-fight.ts";
import { onFire } from "../../shared/rulebook-fire.ts";
import { breathesBy, swimsAsWalks } from "../../shared/rulebook-gills.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { vitalsOf } from "../../shared/rulebook-full.ts";
import { hasDeep, type Stand } from "../../shared/rulebook-map.ts";
import { AIRLESS, breathGiven, breathesSays, depthOf, holdsSays, lacksAir, outOfBreath, quenchedSays, type Depth, type Lungs, type Swimmer } from "../../shared/rulebook-water.ts";
import { outside } from "../../shared/rulebook-wards.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { boardNow } from "./board.ts";
import { tells } from "./clings.ts";
import { fightNow } from "./fight.ts";
import { standingNow } from "./full.ts";
import { getSetting } from "./light.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";
import { vitalsNow } from "./used.ts";

const NOBODY: ReadonlyMap<number, Depth> = new Map();
const kept = new WeakMap<WorldDb, { at: number; storyId: number; depths: ReadonlyMap<number, Depth> }>();

/**
 * Everybody whose whole space is deep water, and nobody who is up in the air over it. Whoever goes over it on wings is
 * among them: whether they do is asked where their Speeds are (`vitalsNow(...).sunk`). Kept until anything is written.
 */
export function depthsNow(world: WorldDb, storyId: number): ReadonlyMap<number, Depth> {
  const at = world.db.version();
  const was = kept.get(world);
  if (was?.at === at && was.storyId === storyId) return was.depths;
  const board = getSetting(world).mode === "full" ? boardNow(world, storyId) : null;
  let depths = NOBODY;
  if (board && hasDeep(board.ground)) {
    const on = lastingNow(world, storyId);
    depths = new Map(
      board.stands.flatMap((s): [number, Depth][] => {
        const depth = heightOf(on, s.personId) > 0 || outside(on, s.personId) ? undefined : depthOf(board.ground, s);
        return depth ? [[s.personId, depth]] : [];
      }),
    );
  }
  kept.set(world, { at, storyId, depths });
  return depths;
}

/** Whether somebody is under water now. */
export const isSunk = (world: WorldDb, storyId: number, personId: number): boolean => depthsNow(world, storyId).has(personId) && vitalsNow(world, storyId, personId).sunk === true;

/** Somebody's place as a blow is struck from it: whether they are over the water there, and whether they swim (docs/rulebook.md R284). */
export function swimmerAt(world: WorldDb, storyId: number, at: Stand): Swimmer {
  if (!depthsNow(world, storyId).has(at.personId)) return { ...at, dry: true };
  const v = vitalsNow(world, storyId, at.personId);
  // Held in place they have their Swim Speed still, and it is 0 for now.
  return { ...at, ...(v.sunk ? {} : { dry: true as const }), ...(swimsAtAll(world, storyId, at.personId) ? { swims: true as const } : {}) };
}

/** Whether somebody has a Swim Speed, whatever keeps them from using it now. */
function swimsAtAll(world: WorldDb, storyId: number, personId: number): boolean {
  const sheet = sheetIn(world, storyId, personId);
  return (vitalsOf(sheet).swim ?? 0) > 0 || swimsAsWalks(sheet, lastingNow(world, storyId), personId);
}

/** Who breathes what. */
export function lungsOf(world: WorldDb, storyId: number, personId: number): Lungs {
  const sheet = sheetIn(world, storyId, personId);
  const has = (id: "water-only" | "long-breath" | "breathes-water"): boolean => hasFeature(sheet.features, id);
  // What a spell gives them counts besides: "Affected creatures also retain their normal mode of respiration."
  return { water: has("breathes-water") || breathesBy(sheet, lastingNow(world, storyId), personId), gills: has("water-only"), holds: has("long-breath") };
}

const short = (g: Given, personId: number): boolean => g.personId === personId && g.source === AIRLESS && (g.what === "breath" || g.what === "choking");
const offOf = (g: Given): Lift => ({ personId: g.personId, what: g.what, by: g.by, source: g.source });

/**
 * A turn is about to pass. Whoever lacks air where they are holds their breath from then on, and suffocates once it has
 * run out: the level of Exhaustion for that is given with everybody else's (clings.ts). "When a creature can breathe
 * again, it removes all levels of Exhaustion it gained from suffocating."
 */
export function breathsAtTurnEnd(world: WorldDb, storyId: number, state: FightState): void {
  const board = boardNow(world, storyId);
  if (!board || getSetting(world).mode !== "full") return;
  const among = (on: readonly Given[], id: number): boolean => on.some((g) => short(g, id));
  for (const f of state.fighters) {
    const on = lastingNow(world, storyId);
    const ends = f.personId === state.turn || (f.of === state.turn && !f.own);
    if (!ends && !among(on, f.personId)) continue;
    if (standingNow(world, storyId, f.personId).state === "dead") continue;
    const lungs = lungsOf(world, storyId, f.personId);
    const depth = isSunk(world, storyId, f.personId) ? depthsNow(world, storyId).get(f.personId) : undefined;
    const held = on.filter((g) => short(g, f.personId));
    // What takes no Exhaustion has no need of air.
    if (!lacksAir(lungs, depth) || keptOff(world, storyId, f.personId, "exhaustion", f.personId)) {
      if (held.length > 0) tells(world, storyId, breathesSays(f.name), { lifts: held.map(offOf) });
      continue;
    }
    if (!ends) continue;
    const con = sheetIn(world, storyId, f.personId).scores.con;
    const breath = held.find((g) => g.what === "breath");
    if (held.length === 0) tells(world, storyId, holdsSays(f.name, con, lungs.gills), { gives: [breathGiven({ id: f.personId, name: f.name }, state.round, con)] });
    else if (breath && state.round > (breath.amount ?? 0)) tells(world, storyId, outOfBreath(f.name), { lifts: [offOf(breath)], gives: [{ what: "choking", personId: f.personId, who: f.name, by: f.personId, source: AIRLESS, until: "fight", amount: 0 }] });
  }
}

/** Whoever burns and is under water burns no longer. rules-glossary/rules-definitions/burning-hazard: "The fire also goes out if it is doused, submerged, or suffocated." */
export function settleDoused(world: WorldDb, storyId: number): void {
  if (depthsNow(world, storyId).size === 0) return;
  for (const f of fightNow(world, storyId)?.fighters ?? []) {
    if (onFire(lastingNow(world, storyId), f.personId) && isSunk(world, storyId, f.personId)) tells(world, storyId, quenchedSays(f.name), { lifts: [{ personId: f.personId, what: "burning" }] });
  }
}
