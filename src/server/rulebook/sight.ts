// Who sees whom in a story now, where a spell's area is Heavily Obscured (src/shared/rulebook-sight.ts,
// docs/rulebook.md R116). Every place that asks whether somebody can be seen through fog asks here: an attack roll,
// a shot with an enemy beside them, an Opportunity Attack, and a Reaction that answers somebody seen.

import { classStateOf } from "../../shared/rulebook-classes.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { obscuring, unseenIn, type Sight, type Unseen } from "../../shared/rulebook-sight.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { getSetting, sheetOf } from "./light.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, stanceNow } from "./stance.ts";

/**
 * What somebody has to see with where others see nothing: the senses on their sheet (in a Beast's form, the
 * Beast's), a Warlock's Devil's Sight, and Immunity to the Blinded condition, which keeps a cloud from blinding them.
 */
export function sightOf(world: WorldDb, storyId: number, personId: number): Sight {
  const features = sheetIn(world, storyId, personId).features;
  const close = hasFeature(features, "blindsight-close");
  const invocations = classStateOf(sheetOf(world, personId))?.picks?.invocations ?? [];
  return {
    all: hasFeature(features, "blindsight") || keptOff(world, storyId, personId, "blinded") !== undefined,
    close,
    // A sheet that says "Blindsight or Truesight" and no more has one or the other, and either sees in Darkness. With
    // a Blindsight of 10 feet beside it, it is that Blindsight, which reaches no farther.
    dark: (hasFeature(features, "true-senses") && !close) || invocations.includes("devils-sight"),
  };
}

/**
 * What keeps one from seeing another now: the Heavily Obscured area one of them stands in. Undefined when nothing of
 * the kind does. `close`: they are known to be within reach of each other, as for a blow by hand; left out, whether
 * they stand beside each other is read from the fight.
 */
export function unseenNow(world: WorldDb, storyId: number, looker: number, seen: number, opts: { close?: boolean; lasting?: readonly Given[] } = {}): Unseen | undefined {
  if (looker === seen || getSetting(world).mode !== "full") return undefined;
  const on = opts.lasting ?? lastingNow(world, storyId);
  // Neither stands in such an area: the usual case, and no sheet is read for it.
  if (obscuring(on, looker).length === 0 && obscuring(on, seen).length === 0) return undefined;
  const close = opts.close ?? stanceNow(world, storyId).near.get(looker)?.has(seen) === true;
  return unseenIn(on, looker, seen, sightOf(world, storyId, looker), close);
}
