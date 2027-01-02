// How somebody against the player goes about a fight (docs/rulebook.md R210).
//
// Whoever fights beside the player weighs everything they could do (rulebook-choose.ts). An enemy does the same, as
// far as it is the kind that would: a thing with no mind walks at whoever is nearest, a beast holds on to its prey, and
// somebody clever picks whom it hurts most to lose. What they are is read off the sheet: the creature's type and its
// Intelligence. Nothing of it is asked of an AI, and nothing of it is in the book.

import { kindOf, type CreatureKind } from "./rulebook-kind.ts";
import type { Sheet } from "./rulebook-play.ts";

/** From the least thought to the most. */
export type Nature = "mindless" | "beast" | "plain" | "clever";

/** The kinds that are nobody's prey and nobody's hunter, where they have no mind to speak of. */
const NO_MIND: readonly CreatureKind[] = ["Construct", "Elemental", "Ooze", "Plant", "Undead"];
/** The kinds that never run, whatever becomes of them. */
const NO_FEAR: readonly CreatureKind[] = ["Construct", "Ooze", "Plant", "Undead"];
/** An Intelligence up to this is an animal's: a wolf has 3. An ogre has 5, and is a dull sort of somebody. */
const ANIMAL = 4;
/** Up to this, one of the kinds above only does what it is there for: a skeleton has 6. */
const EMPTY = 6;
/** From here on somebody plans. */
const PLANS = 13;

export function natureOf(sheet: Sheet): Nature {
  const kind = kindOf(sheet);
  if (kind && NO_MIND.includes(kind) && sheet.scores.int <= EMPTY) return "mindless";
  return kind === "Beast" || (sheet.scores.int <= ANIMAL && kind !== "Humanoid") ? "beast" : sheet.scores.int >= PLANS ? "clever" : "plain";
}

/** Whether they would ever run from a fight. A spirit somebody called stays until it is gone, and a companion goes where its holder goes. */
export const mayRun = (sheet: Sheet): boolean => {
  const kind = kindOf(sheet);
  return !sheet.called && !sheet.companion && !sheet.familiar && !(kind && NO_FEAR.includes(kind));
};

/** What a beast or a thing without a mind never thinks of, by the first word of what it is. */
const BEYOND: Readonly<Partial<Record<Nature, ReadonlySet<string>>>> = {
  mindless: new Set(["potion", "aid", "help", "guard", "back", "off", "wait", "douse", "steps", "throw"]),
  beast: new Set(["potion", "aid", "help", "guard", "back", "wait", "throw"]),
};
export const thinksOf = (nature: Nature, key: string): boolean => BEYOND[nature]?.has(key.split("/")[0]!) !== true;

/** How much more it counts that somebody struck at them last. The cleverer they are, the less they let themselves be drawn. */
export const GRUDGE: Readonly<Record<Nature, number>> = { mindless: 0, beast: 0, plain: 3, clever: 0.5 };

/** How sure it is that they go for whoever struck at them last, for those who have to reckon with them. */
export const turnsBack = (nature: Nature): number => (nature === "clever" ? 0.55 : 0.8);

/** As much as anybody can see of how somebody stands: whether they are Bloodied, never the number. */
export const seenHp = (hp: number, max: number): number => (hp <= 0 ? 0 : Math.max(1, Math.round(max * (hp * 2 <= max ? 0.3 : 0.8))));

/**
 * Whether they have had enough. A beast runs when it is hurt to a quarter of what it has. Anybody else runs when they
 * are Bloodied, at least half of those they came with are down or gone, and no fewer stand against them than with them.
 * Whoever came alone stands to the end.
 */
export function hasEnough(nature: Nature, now: { hp: number; max: number; /** Of their side: how many came, and how many still stand, themselves among them. */ came: number; stand: number; against: number }): boolean {
  if (now.hp <= 0) return false;
  if (nature === "mindless") return false;
  if (nature === "beast") return now.hp * 4 <= now.max;
  return now.came >= 2 && now.stand * 2 <= now.came && now.hp * 2 <= now.max && now.against >= now.stand;
}
