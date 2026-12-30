// The spells cast as a blow lands (docs/rulebook.md R134).
//
// Four of the book's spells have a casting time that names its moment: "Bonus Action, which you take immediately
// after hitting a target with a Melee weapon or an Unarmed Strike" (spells/spell-descriptions/divine-smite; Searing
// Smite's and Shining Smite's are the same but for "a creature"), and "Bonus Action, which you take immediately
// after hitting a creature with a weapon" (spells/spell-descriptions/ensnaring-strike). None of them chooses whom
// it is for: "The target takes an extra 2d8 Radiant damage from the attack."
//
// So the app holds such a spell to the hit it follows: no hit, no casting; it goes at the one who was hit; and what
// it adds is the attack's own damage, rolled by the app. "If the attack involves other damage dice, such as from
// the Rogue's Sneak Attack feature, you also roll those dice twice" (playing-the-game/damage-and-healing/critical-hits).
//
// Pure: the server reads the hit from the story's dice lines (src/server/rulebook/cast.ts), and both cast forms
// say what the spell waits for.

import type { AttackRoll, DamagePart } from "./rulebook-attack.ts";
import { aKind, KIND_FIELD, type CreatureKind } from "./rulebook-kind.ts";
import { ownDoes } from "./rulebook-own-now.ts";
import { weaponOf } from "./rulebook-mastery.ts";
import type { DamageType } from "./rulebook-full.ts";

export interface OnHit {
  /**
   * What the hit has to be made with, by the casting time: "melee" is "a Melee weapon or an Unarmed Strike",
   * "weapon" is "a weapon", which an Unarmed Strike is not. "ranged", for a spell of the world's own: a Ranged weapon.
   */
  with: "melee" | "weapon" | "ranged";
  /** The extra damage "from the attack", cast with a spell slot of the spell's own level. Left out where it deals none as it hits. */
  dice?: { count: number; sides: number; kind: DamageType };
  /** "The damage increases by 1d8 if the target is a Fiend or an Undead": one die more against these. */
  moreFor?: readonly CreatureKind[];
  /** A higher spell slot adds no die. Every one the book prints adds one, so only a spell of the world's own says this. */
  flat?: true;
}

/** A test holds every line against the spell's own words, and the list against every casting time in the book. */
export const ON_HIT: Readonly<Record<string, OnHit>> = {
  "Divine Smite": { with: "melee", dice: { count: 2, sides: 8, kind: "Radiant" }, moreFor: ["Fiend", "Undead"] },
  "Searing Smite": { with: "melee", dice: { count: 1, sides: 6, kind: "Fire" } },
  "Shining Smite": { with: "melee", dice: { count: 2, sides: 6, kind: "Radiant" } },
  "Ensnaring Strike": { with: "weapon" },
};

/** What a spell asks of the hit it follows, or nothing for a spell cast in its own time. */
export const onHit = (spell: string): OnHit | undefined => ON_HIT[spell.replace(/\u2019/g, "'")] ?? ownDoes(spell)?.onHit;

/**
 * equipment/weapons: "A weapon is classified as either Melee or Ranged." The Ranged ones of the Weapons table; a
 * test holds this against it. A Melee weapon that is thrown is a Melee weapon still.
 */
export const RANGED_WEAPONS: readonly string[] = ["Dart", "Light Crossbow", "Shortbow", "Sling", "Blowgun", "Hand Crossbow", "Heavy Crossbow", "Longbow", "Musket", "Pistol"];

/** A hit, as far as a spell that follows it asks. */
export type Hit = Pick<AttackRoll, "personId" | "targetId" | "target" | "name" | "how" | "hit" | "crit">;

/**
 * What an attack was made with: an Unarmed Strike, a Melee weapon or a Ranged one. A weapon of the book is known by
 * its name ("Longsword +1" is a Longsword); any other attack is taken by how it was made.
 */
export function madeWith(attack: Pick<Hit, "name" | "how">): "unarmed" | "melee" | "ranged" {
  if (/\bunarmed strike\b/i.test(attack.name)) return "unarmed";
  const weapon = weaponOf(attack);
  if (weapon) return RANGED_WEAPONS.includes(weapon.name) ? "ranged" : "melee";
  return attack.how;
}

/** Why a spell does not go with this hit, by what it was made with. Empty when it does. */
export function wrongHit(spell: string, rule: OnHit, who: string, attack: Pick<Hit, "name" | "how">): string {
  const made = madeWith(attack);
  if (rule.with === "melee" && made === "ranged") {
    return `${spell} goes with a hit made with a Melee weapon or an Unarmed Strike, and ${who} hit with ${attack.name}${weaponOf(attack) ? ", a Ranged weapon" : ", from a distance"}.`;
  }
  if (rule.with === "ranged" && made !== "ranged") return `${spell} goes with a hit made with a Ranged weapon, and ${who} hit with ${made === "unarmed" ? "an Unarmed Strike" : attack.name}.`;
  if (rule.with === "weapon" && made === "unarmed") return `${spell} goes with a hit made with a weapon, and ${who} hit with an Unarmed Strike.`;
  return "";
}

/** A dice line of the story, as far as this reads it. */
export interface HitLine {
  attack?: Hit;
  book?: { type: string; personId?: number; taken?: number };
  cast?: { personId: number };
  use?: { personId: number };
  spends?: { personId: number };
  fight?: { type: string; next?: string; over?: boolean };
}

/** Why there is no hit to go with: none just now, the last attack missed, or something else was done since. */
export type NoHit = "nothing" | "missed" | "since";

/**
 * The hit a spell cast now would follow: the newest thing its caster did, when that was an attack that hit.
 * "Immediately after hitting": an attack of theirs that missed since, anything else of theirs since, or the turn
 * passing, and the moment is gone. What others did meanwhile (a Reaction of whoever was hit) takes nothing from it.
 * `lines` are oldest first.
 */
export function hitFor(lines: readonly HitLine[], personId: number): { hit: Hit; took?: number } | { none: NoHit; missed?: Hit } {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]!;
    const f = l.fight;
    if (f && (f.type === "start" || f.type === "turn" || f.type === "end" || (f.type === "leave" && (!!f.next || f.over === true)))) break;
    if (l.attack?.personId === personId) return l.attack.hit ? { hit: l.attack, ...(l.book?.type === "damage" && l.book.personId === l.attack.targetId ? { took: l.book.taken ?? 0 } : {}) } : { none: "missed", ...(l.attack ? { missed: l.attack } : {}) };
    if (l.cast?.personId === personId || l.use?.personId === personId || l.spends?.personId === personId) return { none: "since" };
  }
  return { none: "nothing" };
}

/** Why a spell that goes with a hit is not cast now, for whoever would cast it. */
export function noHitWhy(spell: string, who: string, why: NoHit): string {
  if (why === "missed") return `${spell} is cast as a blow lands, and ${who}'s last attack missed. It waits for an attack of theirs that hits.`;
  if (why === "since") return `${spell} is cast straight after the hit, and ${who} has done something else since their last attack. It waits for the next attack of theirs that hits.`;
  return `${spell} is cast as a blow lands, and ${who} has hit nobody just now. They attack first, and cast it straight after an attack of theirs hits.`;
}

/** The same, short, for a spell's button on the fight's screen. */
export function noHitShort(why: NoHit): string {
  if (why === "missed") return "It goes with a hit, and their last attack missed.";
  if (why === "since") return "It goes straight after a hit, and they have done something else since.";
  return "It goes with a hit: they attack first.";
}

/** The spell is for the one who was hit, and somebody else was named. */
export const notTheOneHit = (spell: string, target: string): string => `${spell} goes at the one who was hit: ${target}. Nobody else can be named for it.`;

/** The blow it would go with already dropped them. */
export const hitDropped = (spell: string, target: string, dead: boolean): string =>
  `${target} is ${dead ? "dead" : "at 0 Hit Points"} already: the blow ${spell} would go with dropped them, and there is nothing left for it to do.`;

/**
 * The extra damage the spell adds to the hit, and why it is that much: a die more for each spell slot level above
 * the spell's own, and one more against a kind the spell names. `kind` is undefined where their sheet does not say
 * what they are (src/shared/rulebook-kind.ts): no die is added on a guess, and the note says where it is mended.
 */
export function onHitDamage(spell: string, rule: OnHit, opts: { level: number; slot: number; target: string; kind: CreatureKind | undefined }): { parts: DamagePart[]; why: string[] } {
  if (!rule.dice) return { parts: [], why: [] };
  const { count, sides, kind } = rule.dice;
  const above = slotDice(rule, opts);
  const theirs = rule.moreFor && opts.kind !== undefined && rule.moreFor.includes(opts.kind) ? 1 : 0;
  const why: string[] = [];
  if (above > 0) why.push(`${spell}: ${above}d${sides} more with a level ${opts.slot} spell slot.`);
  if (theirs > 0) why.push(`${spell}: 1d${sides} more, since ${opts.target} is ${aKind(opts.kind!)} by their sheet.`);
  if (rule.moreFor && opts.kind === undefined) {
    why.push(`${spell}: no kind of creature is on ${opts.target}'s sheet, so no die was added for ${kindsWords(rule.moreFor)}. "${KIND_FIELD}" on their sheet says what they are.`);
  }
  return { parts: [{ count: count + above + theirs, sides, plus: 0, kind }], why };
}

/** One die more for each spell slot level above the spell's own. */
const slotDice = (rule: OnHit, opts: { level: number; slot: number }): number => (rule.flat ? 0 : Math.max(0, opts.slot - opts.level));
const kindsWords = (kinds: readonly CreatureKind[]): string => kinds.map(aKind).join(" or ");

/** What the casting's line says of the hit it went with, for the narrator and the player. */
export function onHitSays(who: string, strike: { with: string; crit?: true; missed?: true }): string {
  if (strike.missed) return `It goes with ${who}'s shot with their ${strike.with}, which missed.`;
  return `It goes with ${who}'s hit with their ${strike.with}${strike.crit ? ", a Critical Hit: its dice are rolled twice" : ""}.`;
}

/** For both cast forms: what the spell waits for, and what the app does with it. */
export function onHitKeeps(rule: OnHit, opts: { level: number; slot: number }): string {
  const withWhat = rule.with === "melee" ? "a Melee weapon or an Unarmed Strike" : rule.with === "ranged" ? "a Ranged weapon" : "a weapon";
  const dice = rule.dice ? `${rule.dice.count + slotDice(rule, opts)}d${rule.dice.sides} ${rule.dice.kind} damage` : "";
  const more = rule.moreFor ? `, and 1d${rule.dice?.sides} more against ${kindsWords(rule.moreFor)} by their sheet` : "";
  return `It goes with a hit: cast it straight after an attack with ${withWhat} hits, and it is for the one who was hit.${dice ? ` The app rolls its ${dice} with the casting${more}, twice the dice when the hit was a Critical Hit.` : ""}`;
}
