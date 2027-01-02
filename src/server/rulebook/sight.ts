// Who sees whom in a story now, where a spell's area is Heavily Obscured (src/shared/rulebook-sight.ts,
// docs/rulebook.md R116). Every place that asks whether somebody can be seen through fog asks here: an attack roll,
// a shot with an enemy beside them, an Opportunity Attack, and a Reaction that answers somebody seen. A spell that is
// cast at "a creature you can see" asks `cannotSee`, which counts a Blinded caster and an Invisible or hidden target
// as well (R117).

import { classStateOf } from "../../shared/rulebook-classes.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { gazedBy, type Given } from "../../shared/rulebook-lasting.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { DARK, blindedWhy, hidWhy, invisibleWhy, obscuring, unseenIn, unseenWhy, type Sight, type Unseen } from "../../shared/rulebook-sight.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { countedConditions, getSetting, sheetOf } from "./light.ts";
import { darkHides, darkvisionOf } from "./lit.ts";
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
    // And a devil's Darkvision, "unimpeded by magical Darkness".
    dark: (hasFeature(features, "true-senses") && !close) || invocations.includes("devils-sight") || darkvisionOf(world, storyId, personId).magic === true,
  };
}

/**
 * What keeps one from seeing another now: the Heavily Obscured area one of them stands in. Undefined when nothing of
 * the kind does. `close`: they are known to be within reach of each other, as for a blow by hand; left out, whether
 * they stand beside each other is read from the fight.
 */
/**
 * Why `looker` cannot see `seen` now, in words with no full stop, or undefined when they can (docs/rulebook.md R117).
 * The looker's own Blinded condition, the other's Invisible condition or their hiding, and a Heavily Obscured area,
 * each unless a sense of the looker's sees all the same:
 * - rules-glossary/rules-definitions/blindsight: "you can see anything that isn't behind Total Cover even if you have
 *   the Blinded condition or are in Darkness. Moreover, in that range, you can see something that has the Invisible
 *   condition."
 * - rules-glossary/rules-definitions/truesight: "You see creatures and objects that have the Invisible condition."
 * - rules-glossary/rules-definitions/hide-action: "On a successful check, you have the Invisible condition while hidden."
 * Whether somebody sees themselves the book does not say: the app lets them.
 */
export function cannotSee(world: WorldDb, storyId: number, looker: { id: number; name: string }, seen: { id: number; name: string }, own = false): string | undefined {
  if (looker.id === seen.id || getSetting(world).mode !== "full") return undefined;
  // Gaze of Two Minds: they perceive through another's senses as well, and see whom that one sees.
  const eye = own ? undefined : gazedBy(lastingNow(world, storyId), looker.id);
  if (eye && cannotSee(world, storyId, { id: eye.personId, name: eye.who }, seen, true) === undefined) return undefined;
  const features = sheetIn(world, storyId, looker.id).features;
  const stance = stanceNow(world, storyId);
  const close = stance.near.get(looker.id)?.has(seen.id) === true;
  // Blindsight that reaches them: across the fight, or only whoever is within reach.
  const blindsight = hasFeature(features, "blindsight") || (hasFeature(features, "blindsight-close") && close);
  // Truesight is the sheet's "Blindsight or Truesight" without Blindsight of 10 feet, which reaches no farther than that.
  const truesight = hasFeature(features, "true-senses") && !hasFeature(features, "blindsight-close");
  const has = (id: number, key: string): boolean => countedConditions(world, storyId, id).some((c) => bookCondition(c.name)?.key === key);
  if (has(looker.id, "blinded") && !blindsight) return blindedWhy(looker.name);
  if (!blindsight && !truesight) {
    if (has(seen.id, "invisible")) return invisibleWhy(seen.name);
    if (stance.hidden.has(seen.id)) return hidWhy(seen.name);
  }
  const fog = unseenNow(world, storyId, looker.id, seen.id, { close, own: true });
  return fog ? unseenWhy(looker.name, seen.name, fog) : undefined;
}

export function unseenNow(world: WorldDb, storyId: number, looker: number, seen: number, opts: { close?: boolean; lasting?: readonly Given[]; own?: boolean } = {}): Unseen | undefined {
  if (looker === seen || getSetting(world).mode !== "full") return undefined;
  const on = opts.lasting ?? lastingNow(world, storyId);
  let eyes: Sight | undefined;
  const sight = (): Sight => (eyes ??= sightOf(world, storyId, looker));
  const dark = darkHides(world, storyId, looker, seen, sight);
  // Neither stands in such an area or in the dark: the usual case, and no sheet is read for it.
  if (!dark && obscuring(on, looker).length === 0 && obscuring(on, seen).length === 0) return undefined;
  const eye = opts.own ? undefined : gazedBy(on, looker);
  if (eye && unseenNow(world, storyId, eye.personId, seen, { lasting: on, own: true }) === undefined) return undefined;
  const close = opts.close ?? stanceNow(world, storyId).near.get(looker)?.has(seen) === true;
  return unseenIn(on, looker, seen, sight(), close) ?? (dark ? { source: DARK, inside: "seen" } : undefined);
}
