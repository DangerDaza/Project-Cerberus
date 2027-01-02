// What a weapon asks of whoever holds it (docs/rulebook.md R81). The owner: "we start with the rules as rigid as
// possible then make them lose not the other way around".
//
// - equipment/weapons/properties/heavy: "You have Disadvantage on attack rolls with a Heavy weapon if it's a Melee
//   weapon and your Strength score isn't at least 13 or if it's a Ranged weapon and your Dexterity score isn't at
//   least 13."
// - equipment/weapons/properties/two-handed: "A Two-Handed weapon requires two hands when you attack with it."
// - equipment/weapons/properties/ammunition: "You can use a weapon that has the Ammunition property to make a ranged
//   attack only if you have ammunition to fire from it." "Each attack expends one piece of ammunition. Drawing the
//   ammunition is part of the attack (you need a free hand to load a one-handed weapon). After a fight, you can spend
//   1 minute to recover half the ammunition (round down) you used in the fight; the rest is lost."
//
// A Shield is wielded, and takes the hand that wields it: the book's Animated Shield protects "as if you were wielding
// it, leaving your hands free". So with a Shield on, nothing is used with two hands and nothing is loaded.
//
// Pure: the server refuses and counts by it, the Attack panel says the same before the roll, and a turn the app plays
// leaves out what would be refused.

import type { Attack } from "./rulebook-attack.ts";
import { thingKey, type Thing } from "./rulebook-goods.ts";
import { twoHands } from "./rulebook-hits.ts";
import { weaponOf } from "./rulebook-mastery.ts";
import type { Sheet } from "./rulebook-play.ts";

/** What a weapon fires, as the book's Weapons table names it beside the range. */
export type Ammo = "Arrow" | "Bolt" | "Bullet" | "Needle";

export interface Wielded {
  name: string;
  /** A Ranged weapon: its Heavy property goes by Dexterity. */
  ranged: boolean;
  heavy: boolean;
  /** Two-Handed. A Versatile weapon held in two hands is known from the attack on the sheet (rulebook-hits.ts). */
  two: boolean;
  /** What it fires, or nothing for a weapon without the Ammunition property. */
  fires: Ammo | "";
  loading: boolean;
}

/**
 * equipment/weapons: every weapon of the book that is Heavy, Two-Handed or fires ammunition, with those properties.
 * A test holds this against the book's Weapons table, both ways.
 */
export const WIELDED: readonly Wielded[] = [
  { name: "Greatclub", ranged: false, heavy: false, two: true, fires: "", loading: false },
  { name: "Light Crossbow", ranged: true, heavy: false, two: true, fires: "Bolt", loading: true },
  { name: "Shortbow", ranged: true, heavy: false, two: true, fires: "Arrow", loading: false },
  { name: "Sling", ranged: true, heavy: false, two: false, fires: "Bullet", loading: false },
  { name: "Glaive", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Greataxe", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Greatsword", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Halberd", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Lance", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Maul", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Pike", ranged: false, heavy: true, two: true, fires: "", loading: false },
  { name: "Blowgun", ranged: true, heavy: false, two: false, fires: "Needle", loading: true },
  { name: "Hand Crossbow", ranged: true, heavy: false, two: false, fires: "Bolt", loading: true },
  { name: "Heavy Crossbow", ranged: true, heavy: true, two: true, fires: "Bolt", loading: true },
  { name: "Longbow", ranged: true, heavy: true, two: true, fires: "Arrow", loading: false },
  { name: "Musket", ranged: true, heavy: false, two: true, fires: "Bullet", loading: true },
  { name: "Pistol", ranged: true, heavy: false, two: false, fires: "Bullet", loading: true },
];

/** The score a Heavy weapon asks for. */
export const HEAVY_SCORE = 13;

/** What the book's weapon behind an attack asks, or nothing for an attack that is no such weapon. */
export const wieldedOf = (attack: Pick<Attack, "name">): Wielded | undefined => {
  const name = weaponOf(attack)?.name;
  return name ? WIELDED.find((w) => w.name === name) : undefined;
};

const an = (word: string): string => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`);

/**
 * Why an attack is rolled with Disadvantage for its weapon's weight, or nothing. A stat block's attack stands as it is
 * printed: it is the creature's own, and the book gives it its bonus whole.
 */
export function heavyWhy(sheet: Pick<Sheet, "scores" | "challenge">, attack: Pick<Attack, "name">): string {
  if (sheet.challenge) return "";
  const w = wieldedOf(attack);
  if (!w?.heavy) return "";
  const score = sheet.scores[w.ranged ? "dex" : "str"];
  if (score >= HEAVY_SCORE) return "";
  return `Heavy: ${an(w.name)} asks for a ${w.ranged ? "Dexterity" : "Strength"} of ${HEAVY_SCORE}, and theirs is ${score}. Disadvantage.`;
}

/** How many hands an attack takes beyond the one that holds the weapon: both, or a free one to load it. */
export function handsFor(attack: Pick<Attack, "name" | "damage">, how: "melee" | "ranged"): "two" | "loads" | "" {
  if (how === "melee") return twoHands(attack, "melee") ? "two" : "";
  const w = wieldedOf(attack);
  // A melee weapon thrown, or a shot with something that is no weapon of the book's.
  if (!w?.ranged) return "";
  return w.two ? "two" : w.fires ? "loads" : "";
}

/** Why someone with a Shield on cannot make this attack, or nothing. */
export function shieldProblem(sheet: Pick<Sheet, "worn">, attack: Pick<Attack, "name" | "damage">, how: "melee" | "ranged", who: string): string {
  if (!sheet.worn?.shield) return "";
  const hands = handsFor(attack, how);
  if (!hands) return "";
  const weapon = weaponOf(attack)?.name ?? attack.name;
  return hands === "two"
    ? `${who} has a Shield on, and ${an(weapon)} is used with two hands. The Shield comes off on their sheet, where it says what they wear.`
    : `${who} has a Shield on, and ${an(weapon)} is loaded with a free hand. The Shield comes off on their sheet, where it says what they wear.`;
}

// ---- ammunition ---------------------------------------------------------------------------------

const AMMO_WORDS: Record<Ammo, [string, string]> = { Arrow: ["arrow", "arrows"], Bolt: ["bolt", "bolts"], Bullet: ["bullet", "bullets"], Needle: ["needle", "needles"] };

/** "1 arrow", "16 arrows", "no arrows". */
export const ammoWords = (ammo: Ammo, n: number): string => `${n === 0 ? "no" : n} ${AMMO_WORDS[ammo][n === 1 ? 0 : 1]}`;

/** What an attack fires, when it is a shot with one of the book's Ammunition weapons. */
export function firesOf(attack: Pick<Attack, "name">, how: "melee" | "ranged"): { ammo: Ammo; weapon: string } | undefined {
  if (how !== "ranged") return undefined;
  const w = wieldedOf(attack);
  return w?.fires ? { ammo: w.fires, weapon: w.name } : undefined;
}

/** A Sling's bullets are not a firearm's: a thing that names the other kind does not fit. */
const WRONG: Readonly<Record<string, RegExp>> = { Sling: /\bfirearm|\bmusket|\bpistol/, Musket: /\bsling\b/, Pistol: /\bsling\b/ };

/**
 * The thing among what someone carries that a weapon can fire, or nothing. It is known by the word it is counted in:
 * "20 Arrows", "Silvered Arrows" and "an arrow" are arrows; a "Crossbow Bolt Case" and "a bolt of cloth" are not bolts.
 * The book's own table names two of them with a comma, "Bullets, Firearm" and "Bullets, Sling": the word before the
 * comma is the one counted.
 */
export function ammoIn(things: readonly Thing[], ammo: Ammo, weapon: string): Thing | undefined {
  const want = thingKey(ammo);
  return things.find((t) => {
    if (t.count <= 0) return false;
    const key = thingKey(t.name);
    const head = thingKey(t.name.split(",")[0]!);
    if (/\sof\s/.test(head)) return false;
    return head.split(" ").at(-1) === want && !WRONG[weapon]?.test(key);
  });
}

/** What someone carries, as far as this needs it. `kept`: something was written down for them at some time. */
export interface Pack {
  kept: boolean;
  things: readonly Thing[];
}

/** What a weapon asks of whoever holds it, for one attack about to be made. */
export interface Wielding {
  /** Why the attack cannot be made at all. Empty when it can. */
  cannot: string;
  /** Why it is rolled with Disadvantage. Empty when its weight does nothing. */
  heavy: string;
  /** The piece of ammunition it takes: the thing as the pack names it, and how many are left once it is gone. */
  shot?: { thing: string; ammo: Ammo; left: number };
}

/**
 * Everything of this file for one attack. Ammunition is counted for anyone something was ever written down for, the
 * starting equipment of their class among it. Someone nothing was written down for (most opponents) is taken to have
 * what their attacks need: there is nothing true to count.
 */
export function wielding(sheet: Pick<Sheet, "scores" | "challenge" | "worn">, attack: Pick<Attack, "name" | "damage">, how: "melee" | "ranged", who: string, pack: Pack): Wielding {
  const heavy = heavyWhy(sheet, attack);
  const shield = shieldProblem(sheet, attack, how, who);
  if (shield) return { cannot: shield, heavy };
  const fires = firesOf(attack, how);
  if (!fires || !pack.kept) return { cannot: "", heavy };
  const thing = ammoIn(pack.things, fires.ammo, fires.weapon);
  if (!thing) {
    return {
      cannot: `${who} has ${ammoWords(fires.ammo, 0)} for the ${fires.weapon}. Each shot takes one of what they carry: it is written down under Belongings.`,
      heavy,
    };
  }
  return { cannot: "", heavy, shot: { thing: thing.name, ammo: fires.ammo, left: thing.count - 1 } };
}

/** What a shot will take, said before it is made. */
export const takesWhy = (shot: NonNullable<Wielding["shot"]>): string => `It takes one ${AMMO_WORDS[shot.ammo][0]}: they have ${shot.left + 1}.`;

/** What a shot says of the piece it took. */
export const shotWhy = (shot: NonNullable<Wielding["shot"]>): string => `One ${AMMO_WORDS[shot.ammo][0]} is spent: ${ammoWords(shot.ammo, shot.left)} left.`;

// ---- gathering it after a fight -------------------------------------------------------------------

/** One line of a story, as far as this needs it, in the order they happened. */
export type ShotLine =
  | { type: "start" }
  | { type: "end" }
  /** An attack that took a piece of ammunition. */
  | { type: "shot"; personId: number; thing: string }
  /** Something laid on the ground out of a pack, and the minutes it takes to have it back (docs/rulebook.md R238). */
  | { type: "laid"; personId: number; thing: string; minutes: number }
  /** Someone gathered what they had shot. */
  | { type: "gathered"; personId: number };

/** What one kind of ammunition comes to after a fight: how many were shot in it, and how many come back. */
export interface Gather {
  thing: string;
  shot: number;
  back: number;
  /** It was laid on the ground and not shot, and comes back whole: the minutes one of them takes. */
  laid?: number;
}

/**
 * What someone can gather now: half of each kind of ammunition they shot in the fight that ended last, rounded down,
 * and all of what they laid on the ground in it: "It takes 10 minutes to recover the Caltrops."
 * Nothing while a fight is on, nothing for a fight they gathered after already, and nothing for a shot outside a
 * fight, which the book's sentence does not speak of.
 */
export function gatherable(lines: readonly ShotLine[], personId: number): Gather[] {
  let fighting = false;
  let shot = new Map<string, Gather>();
  for (const line of lines) {
    if (line.type === "start") {
      fighting = true;
      shot = new Map();
    } else if (line.type === "end") fighting = false;
    else if (line.personId !== personId) continue;
    else if (line.type === "gathered") shot = new Map();
    else if (fighting) {
      const key = thingKey(line.thing);
      const had = shot.get(key) ?? { thing: line.thing, shot: 0, back: 0 };
      if (line.type === "laid") shot.set(key, { ...had, shot: had.shot + 1, back: had.back + 1, laid: line.minutes });
      else shot.set(key, { ...had, shot: had.shot + 1, back: Math.floor((had.shot + 1) / 2) });
    }
  }
  return fighting ? [] : [...shot.values()];
}

/** "7 Arrows", and "1 Arrow" for one of something named in the plural. */
export const pieces = (n: number, thing: string): string => `${n} ${n === 1 && /[^s]s$/i.test(thing) ? thing.slice(0, -1) : thing}`;

const listed = (parts: readonly string[]): string => (parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** What was shot, and what comes back, in words: "7 Arrows and 2 Bolts". */
export const shotWords = (list: readonly Gather[]): string => listed(list.map((g) => pieces(g.shot, g.thing)));
export const backWords = (list: readonly Gather[]): string => listed(list.map((g) => pieces(g.back, g.thing)));

const apartBy = (list: readonly Gather[]): { shot: Gather[]; laid: Gather[]; minutes: number } => {
  const laid = list.filter((g) => g.laid !== undefined);
  return { shot: list.filter((g) => g.laid === undefined), laid, minutes: laid.reduce((n, g) => n + g.shot * g.laid!, 0) };
};

/** What there is to gather, over the button. */
export function gatherAsks(who: string, list: readonly Gather[]): string {
  const { shot, laid, minutes } = apartBy(list);
  return [
    ...(shot.length > 0 ? [`In the fight that just ended ${who} shot ${shotWords(shot)}. A minute spent looking finds half again, rounded down, and the rest is lost.`] : []),
    ...(laid.length > 0 ? [`${shot.length > 0 ? "They" : `In the fight that just ended ${who}`} laid ${shotWords(laid)} on the ground. ${minutes > 0 ? `Picking all of it up takes ${minutes} minutes.` : "It can be picked up again."}`] : []),
  ].join(" ");
}

/** The line a gathering leaves in the story. */
export function gatherLine(who: string, list: readonly Gather[]): string {
  const { shot, laid, minutes } = apartBy(list);
  return [
    ...(shot.length > 0 ? [`${who} spends a minute gathering what was shot in the fight: of ${shotWords(shot)}, ${backWords(shot)} can be used again. The rest is lost.`] : []),
    ...(laid.length > 0 ? [`${who} ${minutes > 0 ? `spends ${minutes} minutes picking up` : "picks up"} what they laid on the ground in the fight: ${backWords(laid)}.`] : []),
  ].join(" ");
}
