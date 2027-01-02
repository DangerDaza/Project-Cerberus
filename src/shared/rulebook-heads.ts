// A Hydra's heads (docs/rulebook.md R254). monsters-a-z/hydra: "The hydra has five heads. Whenever the hydra takes 25 damage
// or more on a single turn, one of its heads dies." How many it has now is a thing that lasts on it (`heads`, by `amount`), and
// what it is without one is what its stat block begins with.

import type { Given } from "./rulebook-lasting.ts";
import type { ActWords } from "./rulebook-acts.ts";
import { traitOf } from "./rulebook-traits.ts";

/** How many heads somebody has now. Nothing for whoever has no more than anybody else. */
export function headsOf(sheet: { acts?: readonly ActWords[] }, on: readonly Given[], personId: number): number | undefined {
  const trait = sheet.acts?.some((a) => a.trait) ? traitOf(sheet, "heads") : undefined;
  return trait && (on.findLast((g) => g.what === "heads" && g.personId === personId)?.amount ?? trait.does.count);
}

/** "For each head the hydra has beyond one, it gets an extra Reaction that can be used only for Opportunity Attacks." How many that is. */
export function snapsOf(sheet: { acts?: readonly ActWords[] }, on: readonly Given[], personId: number): number {
  const heads = headsOf(sheet, on, personId) ?? 0;
  return heads > 1 && traitOf(sheet, "snaps") ? heads - 1 : 0;
}

/** Its Multiattack as it is with so many: "The hydra makes as many Bite attacks as it has heads." (rulebook-multiattack.ts) */
export const withHeads = (multiattack: string, heads: number): string => multiattack.replace(/(as many .+? attacks? as it has heads)(?: \(\d+\))?/i, `$1 (${heads})`);

const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const headCount = (n: number): string => WORDS[n] ?? String(n);

export const headDies = (who: string, left: number): string => (left > 0 ? `One of ${who}'s heads dies. It has ${headCount(left)} left.` : `The last of ${who}'s heads dies, and ${who} with it.`);
export const headsGrow = (who: string, grown: number, now: number): string => `${headCount(grown)[0]!.toUpperCase()}${headCount(grown).slice(1)} new heads grow on ${who}. It has ${headCount(now)} now.`;
export const headsKept = (who: string, kinds: readonly string[]): string => `${kinds.join(" or ")} damage keeps new heads from growing on ${who}.`;
