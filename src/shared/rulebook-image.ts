// Mirror Image, in words and numbers (docs/rulebook.md R103): the duplicates, the d6 thrown for each when an attack
// roll hits whoever has them, and the duplicate that is hit instead.
//
// spells/spell-descriptions/mirror-image: "Three illusory duplicates of yourself appear in your space." "Each time a
// creature hits you with an attack roll during the spell's duration, roll a d6 for each of your remaining
// duplicates. If any of the d6s rolls a 3 or higher, one of the duplicates is hit instead of you, and the duplicate
// is destroyed. The duplicates otherwise ignore all other damage and effects. The spell ends when all three
// duplicates are destroyed." "A creature is unaffected by this spell if it has the Blinded condition, Blindsight, or
// Truesight."
//
// Nothing here knows of a story: the server throws the dice (src/server/rulebook/image.ts) and the lines keep what
// came of them.

/** "Three illusory duplicates of yourself appear in your space." */
export const DUPLICATES = 3;
/** "If any of the d6s rolls a 3 or higher". */
export const IMAGE_AT = 3;
export const IMAGE_SIDES = 6;

/** An attack roll that hit, and struck a duplicate instead: the d6s as they fell, and how many duplicates are left. */
export interface ImageHit {
  dice: number[];
  left: number;
  /** The spell's name. */
  source: string;
}

/** Whether a duplicate is hit instead: "If any of the d6s rolls a 3 or higher". */
export const imageStruck = (dice: readonly number[]): boolean => dice.some((d) => d >= IMAGE_AT);

const list = (dice: readonly number[]): string => (dice.length <= 1 ? String(dice[0] ?? "") : `${dice.slice(0, -1).join(", ")} and ${dice.at(-1)}`);
const count = (n: number): string => (n === 1 ? "the 1 duplicate" : `each of the ${n} duplicates`);

/** What the d6s came to, for the reasons beside the roll. */
export function imageWhy(source: string, target: string, dice: readonly number[], left: number): string {
  const thrown = `${source}: a d6 for ${count(dice.length)} of ${target} came up ${list(dice)}.`;
  if (!imageStruck(dice)) return `${thrown} ${dice.length === 1 ? "It is not" : "None is"} ${IMAGE_AT} or higher: the hit is ${target}'s own.`;
  return `${thrown} A duplicate is hit instead of ${target} and is destroyed. ${left > 0 ? `${left} ${left === 1 ? "is" : "are"} left.` : `It was the last: ${source} ends.`}`;
}

/** Why no d6 was thrown: the attacker is one the spell does nothing against. */
export const unfooledWhy = (source: string, attacker: string, how: string): string => `${source} does nothing against ${attacker}, who ${how}.`;

/** What the story's line says of it, after the attack roll's own numbers: what the narrator reads. */
export const imageSays = (target: string, left: number): string => `It strikes a duplicate of ${target}, which is destroyed: nothing is done to ${target}.${left === 0 ? ` That was the last of the duplicates.` : ""}`;
