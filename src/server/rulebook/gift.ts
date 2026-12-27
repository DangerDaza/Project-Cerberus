// A Goliath's Giant Ancestry as it goes with a hit: Fire's Burn, Frost's Chill
// and Hill's Tumble (character-origins/character-species/species-descriptions/goliath).
//
// "When you hit a target with an attack roll and deal damage to it": a weapon,
// a bare hand and a spell attack alike. Asked for before the roll, it is spent
// only when the hit did damage and the target is still there to feel it.

import type { DamageRolled } from "../../shared/rulebook-attack.ts";
import { rollDamage } from "../../shared/rulebook-attack.ts";
import { HIT_GIFTS, giftOf, type GiantGift, type GiftDone } from "../../shared/rulebook-born.ts";
import { GIANT } from "../../shared/rulebook-classes.ts";
import { bornOf } from "../../shared/rulebook-played.ts";
import { largeOrSmaller } from "../../shared/rulebook-play.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { sheetOf } from "./light.ts";
import { usesNow } from "./used.ts";

/** The gift someone can put behind a hit now, or null: not a Goliath, another gift, none left before a Long Rest, or in a Beast's form. */
export function giftReady(world: WorldDb, storyId: number, personId: number): GiantGift | null {
  const { kin, born } = bornOf(sheetOf(world, personId));
  const id = kin === "goliath" ? HIT_GIFTS.find((g) => g === born?.gift) : undefined;
  const now = id ? usesNow(world, storyId, personId) : null;
  const max = now?.resources.find((r) => r.id === GIANT)?.max ?? 0;
  return id && now && !now.state.on.includes("wild-shape") && (now.state.spent[GIANT] ?? 0) < max ? id : null;
}

/** The damage a gift adds. A Critical Hit rolls its dice twice, as it does every other die of the attack. */
export function giftDamage(id: GiantGift, crit: boolean, die: (sides: number) => number): DamageRolled[] {
  if (id === "fire") return rollDamage([{ count: 1, sides: 10, plus: 0, kind: "Fire" }], crit, die);
  if (id === "frost") return rollDamage([{ count: 1, sides: 6, plus: 0, kind: "Cold" }], crit, die);
  return [];
}

/** Why a gift that was asked for has nothing to do against someone, or nothing. */
export function giftIdle(world: WorldDb, id: GiantGift, target: { id: number; name: string }, at: { up: boolean; prone: boolean }): string {
  const name = giftOf(id)?.name ?? "";
  if (!at.up) return `${name} was not needed and is not spent: ${target.name} is down.`;
  if (id === "hill" && at.prone) return `${name} is not spent: ${target.name} is on the ground already.`;
  // "If the target is Large or smaller".
  if (id === "hill" && !largeOrSmaller(sheetOf(world, target.id))) return `${name} is not spent: ${target.name} is bigger than Large.`;
  return "";
}

export function giftDone(id: GiantGift, by: { id: number; name: string }, target: { id: number; name: string }): GiftDone {
  const name = giftOf(id)?.name ?? "";
  const did =
    id === "fire" ? `flames burst over ${target.name}` : id === "frost" ? `bitter cold takes hold of ${target.name}, who is 10 feet slower until ${by.name}'s next turn` : `${target.name} is knocked to the ground`;
  return { personId: by.id, targetId: target.id, id, says: `${name}: ${did}.` };
}
