// What somebody held and let fall: Fear has them "drop whatever it is holding", so does a Command to, and whoever falls
// Unconscious lets go of it too (docs/rulebook.md R280). The app knows of two things a hand holds: the weapon they fight with, and a light. The weapon lies where they
// stood until they pick it up again, and nobody strikes with what lies on the ground.
//
// Pure rules, held against the book's sentences by tests/unit/rulebook-drops.test.ts.

import type { Attack } from "./rulebook-attack.ts";
import { lampNamed } from "./rulebook-lamps.ts";
import type { Given, Lift } from "./rulebook-lasting.ts";
import { feetApart, type Square, type Stand } from "./rulebook-map.ts";
import { weaponOf } from "./rulebook-mastery.ts";

/** How near they have to be to what lies there, as to everything they reach for. */
export const FEET_TO_PICK = 5;

/** What of theirs lies on the ground, each weapon once. */
export const droppedOf = (on: readonly Given[], personId: number): Given[] => on.filter((g) => g.what === "dropped" && g.personId === personId && g.word !== undefined);

/** The weapon this attack is made with, when it is one they let fall. */
export const fellFor = (on: readonly Given[], personId: number, attack: Pick<Attack, "name">): Given | undefined => {
  const weapon = weaponOf(attack)?.name;
  return weapon === undefined ? undefined : droppedOf(on, personId).find((g) => g.word === weapon);
};

/** Whether it is within their reach. Without a map it always is: the app does not know how far they went. */
export const nearDrop = (g: Pick<Given, "lies">, me: Stand | null | undefined): boolean => !g.lies || !me || feetApart(me, { ...g.lies, size: "medium" }) <= FEET_TO_PICK;

/** Why an attack cannot be made with what lies out of their reach, or nothing. `own`: it is their own turn, in which they can pick it up. */
export function lostWhy(on: readonly Given[], personId: number, attack: Pick<Attack, "name">, me: Stand | null | undefined, own = true): string {
  const g = fellFor(on, personId, attack);
  if (!g) return "";
  if (!nearDrop(g, me)) return `${g.who} let go of their ${g.word}, and it lies ${feetApart(me!, { ...g.lies!, size: "medium" })} feet away.`;
  return own ? "" : `${g.who} let go of their ${g.word}, and it lies on the ground. On their own turn they can pick it up again.`;
}

/**
 * What they fight with: the weapon of their last attack in this fight, and the other one when both are Light and both
 * struck in it; before they struck at all, the first weapon on their sheet. Claws and fists are not held.
 * `struck`: the names of the attacks they made in this fight, the last one first. `bare`: they let go of all they held
 * since, and have only what they struck with or picked up after that.
 */
export function wieldedNow(attacks: readonly Pick<Attack, "name">[], struck: readonly string[], dropped: readonly string[] = [], bare = false): string[] {
  const has = attacks.flatMap((a) => weaponOf(a) ?? []).filter((w) => !dropped.includes(w.name));
  const used = struck.flatMap((name) => weaponOf({ name }) ?? []).filter((w) => has.some((h) => h.name === w.name));
  const first = used[0] ?? (bare ? undefined : has[0]);
  if (!first) return [];
  const other = first.light ? used.find((w) => w.light && w.name !== first.name) : undefined;
  return [first.name, ...(other ? [other.name] : [])];
}

/** What it is there by. Not by the spell that had them drop it: it lies there when that has ended. */
const LET_GO = "Dropped";
export const droppedGiven = (who: { id: number; name: string }, by: number, weapon: string, at: Square | undefined): Given => ({
  what: "dropped",
  personId: who.id,
  who: who.name,
  by,
  source: LET_GO,
  until: "fight",
  word: weapon,
  ...(at ? { lies: { x: at.x, y: at.y } } : {}),
});
export const pickedUp = (g: Given): Lift => ({ personId: g.personId, what: "dropped", ...(g.word !== undefined ? { word: g.word } : {}) });

export const dropsSays = (who: string, things: readonly string[]): string => (things.length === 0 ? "" : `${who} drops ${things.join(" and ")}.`);

/** What the short words of a line say of it: what fell out of whose hand, and nothing where nobody let go of anything. */
export function fellSays(line: { gives?: readonly Given[] }): string {
  const things = new Map<string, string[]>();
  for (const g of line.gives ?? []) {
    const thing = g.what === "dropped" && g.word !== undefined ? `their ${g.word}` : g.what === "glows" && g.word === "down" ? lampNamed(g.source)?.the.replace(/^the /, "their lit ") : undefined;
    if (thing) things.set(g.who, [...(things.get(g.who) ?? []), thing]);
  }
  return [...things].map(([who, all]) => dropsSays(who, all)).join(" ");
}
/** And what somebody has in hand again. */
export const pickedSays = (line: { lifts?: readonly Lift[] }, who: string): string => (line.lifts ?? []).flatMap((l) => (l.what === "dropped" && l.word !== undefined ? [picksWhy(who, l.word)] : [])).join(" ");

export const picksWhy = (who: string, weapon: string): string => `${who} picks up their ${weapon} again.`;
