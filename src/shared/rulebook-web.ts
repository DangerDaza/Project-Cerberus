// Cutting somebody out of a web (docs/rulebook.md R225).
//
// A Giant Spider's Web holds whoever fails its saving throw with something that can itself be struck: "The target has the
// Restrained condition until the web is destroyed (AC 10; HP 5; Vulnerability to Fire damage; Immunity to Poison and
// Psychic damage)." An Ettercap's is proof against Bludgeoning damage as well. rules-glossary/rules-definitions/
// breaking-objects: "Objects can be harmed by attacks and by some spells, using the rules below."
//
// So it is an attack roll against the web, in place of an attack at somebody. What the web has left is kept on what
// holds them (`web` in rulebook-lasting.ts), and with its last Hit Point they are free.
//
// A Roper's tentacle is struck at in the same way (docs/rulebook.md R273): "The tentacle can be damaged, freeing a creature
// it has Grappled when destroyed (AC 20, HP 10, Immunity to Poison and Psychic damage)."

import { averageOf, type Attack, type DamagePart } from "./rulebook-attack.ts";
import type { Given } from "./rulebook-lasting.ts";

/** The name its line goes by, and the id it is kept under among the things done (`use.action`). */
export const CUT = "Cut the web";
export const CUT_ID = "cut";

export type WebOn = Given & { web: NonNullable<Given["web"]> };

/** What is struck at, in a sentence: "the web", or the limb that holds them. */
export const webWord = (web: WebOn["web"]): string => `the ${web.limb ?? "web"}`;
/** The button for whoever is in it, and for a friend beside them. */
export const cutPress = (web: WebOn["web"], friend = ""): string => (web.limb ? (friend ? `Strike ${webWord(web)} that holds ${friend}` : `Strike ${webWord(web)}`) : friend ? `Cut ${friend} out of the web` : CUT);

/** The web that holds somebody, where one does. */
export const webOn = (on: readonly Given[], personId: number): WebOn | undefined => on.find((g): g is WebOn => g.web !== undefined && g.personId === personId);

/** What a hit with an attack comes to against a web on average: nothing of what it is immune to, twice what it is vulnerable to. */
export const cutsFor = (web: WebOn["web"], damage: readonly DamagePart[]): number =>
  damage.reduce((sum, p) => sum + (web.immune.includes(p.kind) ? 0 : averageOf(p) * (web.vulnerable.includes(p.kind) ? 2 : 1)), 0);

/** The attack of theirs that does the most to a web, of those made by hand: nothing when none of them harms it. */
export function cutsBest<A extends Pick<Attack, "damage" | "bonus">>(web: WebOn["web"], attacks: readonly A[]): A | undefined {
  /** By what a turn of it is worth: how likely it is to hit, and no more than the web has left. */
  const worth = (a: A): number => Math.min(web.hp, cutsFor(web, a.damage)) * Math.min(0.95, Math.max(0.05, (21 + a.bonus - web.ac) / 20));
  return attacks.filter((a) => cutsFor(web, a.damage) > 0).sort((a, b) => worth(b) - worth(a))[0];
}

/** What the button says it does. */
export const cutDoes = (web: WebOn["web"], own: boolean): string =>
  `An attack at ${webWord(web)}, in place of one at somebody${own ? "" : ", from beside them"}: Armor Class ${web.ac}, ${web.hp} Hit Point${web.hp === 1 ? "" : "s"}${web.vulnerable.length > 0 ? `, and ${web.vulnerable.join(" and ").toLowerCase()} does it twice the damage` : ""}`;
export const noWeb = (who: string): string => `${who} is in no web that can be cut.`;
export const cutsNothing = (who: string, web: WebOn["web"]): string => `${who} has nothing in hand that would harm ${webWord(web)}.`;
export const notThis = (attack: string, web: WebOn["web"]): string => `${attack} does ${web.limb ? webWord(web) : "a web"} no harm.`;
