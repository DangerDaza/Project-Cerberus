// Playing by the rule book, the Full way: the duplicates of a Mirror Image, and the attack roll that strikes one.
//
// spells/spell-descriptions/mirror-image: "Each time a creature hits you with an attack roll during the spell's
// duration, roll a d6 for each of your remaining duplicates. If any of the d6s rolls a 3 or higher, one of the
// duplicates is hit instead of you, and the duplicate is destroyed. The duplicates otherwise ignore all other damage
// and effects. The spell ends when all three duplicates are destroyed. A creature is unaffected by this spell if it
// has the Blinded condition, Blindsight, or Truesight."
//
// The casting's line keeps the duplicates (src/shared/rulebook-spell-leaves.ts). The d6s are thrown here, inside the
// line of the attack or the spell whose attack roll hit, by whoever has the duplicates and before anything a hit
// does. A line that destroys one keeps how many are left, with the time the spell still had; the last one ends it.

import type { WorldDb } from "../db/worlddb.ts";
import { classKeyOf, classStateOf } from "../../shared/rulebook-classes.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { IMAGE_SIDES, imageStruck, imageWhy, type ImageHit } from "../../shared/rulebook-image.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { dieOf } from "./dice.ts";
import { countedConditions } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow } from "./stance.ts";

/** The duplicates around someone now, if a line of the fight left any. */
export const imageOn = (world: WorldDb, storyId: number, personId: number): Given | undefined =>
  lastingNow(world, storyId).find((g) => g.what === "duplicates" && g.personId === personId && (g.amount ?? 0) > 0);

/**
 * How an attacker is one the spell does nothing against, or "" when they are not: "A creature is unaffected by this
 * spell if it has the Blinded condition, Blindsight, or Truesight." A stat block's Senses are on its sheet as a
 * feature; a Ranger has Blindsight from level 18 (Feral Senses) and a Warlock Truesight with Witch Sight. How far
 * such a sense reaches is not held against where anyone stands: the app keeps no distances.
 */
export function unfooled(world: WorldDb, storyId: number, personId: number): string {
  if (countedConditions(world, storyId, personId).some((c) => bookCondition(c.name)?.key === "blinded")) return "is Blinded";
  const sheet = sheetIn(world, storyId, personId);
  if (hasFeature(sheet.features, "true-senses")) return "has Blindsight or Truesight";
  const cls = classStateOf(sheet);
  if (cls && classKeyOf(cls.cls) === "ranger" && cls.level >= 18) return "has Blindsight (Feral Senses)";
  if (cls && classKeyOf(cls.cls) === "warlock" && (cls.picks?.invocations ?? []).includes("witch-sight")) return "has Truesight (Witch Sight)";
  return "";
}

/** The d6s as they fell for one attack roll that hit. */
export interface ImageThrown {
  dice: number[];
  /** A duplicate was hit instead. */
  struck: boolean;
  /** How many duplicates are left after it. */
  left: number;
  /** For the reasons beside the roll. */
  why: string;
  /** What the attack roll keeps of it, when a duplicate was hit. */
  image?: ImageHit;
}

/** Throws a d6 for each duplicate that is left. They are the dice of whoever has the duplicates. */
export function imageThrow(image: Given, target: { id: number; name: string }, left = image.amount ?? 0): ImageThrown {
  const dice = Array.from({ length: left }, () => dieOf(target.id, IMAGE_SIDES));
  const struck = imageStruck(dice);
  const after = struck ? left - 1 : left;
  return { dice, struck, left: after, why: imageWhy(image.source, target.name, dice, after), ...(struck ? { image: { dice, left: after, source: image.source } } : {}) };
}

/**
 * What a line that destroyed a duplicate keeps: the duplicates that are left, given again in the first one's place
 * with the time it still had (`passed`), or the spell lifted with the last of them.
 */
export function imageKept(image: Given, left: number): { gives: Given[]; lifts: Lift[] } {
  return left > 0 ? { gives: [{ ...image, amount: left, passed: true }], lifts: [] } : { gives: [], lifts: [{ personId: image.personId, what: "duplicates", by: image.by, source: image.source }] };
}
