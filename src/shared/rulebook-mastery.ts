// The mastery properties of weapons (equipment/weapons/mastery-properties), which happen by themselves for whoever has them
// (docs/rulebook.md R54). Which weapon has which is the book's Weapons table; a test holds this one against it.
//
// What a mastery leaves behind it, such as Advantage on the next attack, is read back from the attack's own line
// (rulebook-tell.ts), so Undo takes it back.

import type { Attack } from "./rulebook-attack.ts";
import { classKeyOf, classStateOf, masteryCount } from "./rulebook-classes.ts";
import { abilityModifier, type Sheet } from "./rulebook-play.ts";

export type Mastery = "Cleave" | "Graze" | "Nick" | "Push" | "Sap" | "Slow" | "Topple" | "Vex";

/** `with`: the ability it is attacked with; "either" for Finesse, where the better of the two is taken. */
export const WEAPONS: readonly { name: string; mastery: Mastery; with: "str" | "dex" | "either"; light: boolean }[] = [
  { name: "Club", mastery: "Slow", with: "str", light: true },
  { name: "Dagger", mastery: "Nick", with: "either", light: true },
  { name: "Greatclub", mastery: "Push", with: "str", light: false },
  { name: "Handaxe", mastery: "Vex", with: "str", light: true },
  { name: "Javelin", mastery: "Slow", with: "str", light: false },
  { name: "Light Hammer", mastery: "Nick", with: "str", light: true },
  { name: "Mace", mastery: "Sap", with: "str", light: false },
  { name: "Quarterstaff", mastery: "Topple", with: "str", light: false },
  { name: "Sickle", mastery: "Nick", with: "str", light: true },
  { name: "Spear", mastery: "Sap", with: "str", light: false },
  { name: "Dart", mastery: "Vex", with: "dex", light: false },
  { name: "Light Crossbow", mastery: "Slow", with: "dex", light: false },
  { name: "Shortbow", mastery: "Vex", with: "dex", light: false },
  { name: "Sling", mastery: "Slow", with: "dex", light: false },
  { name: "Battleaxe", mastery: "Topple", with: "str", light: false },
  { name: "Flail", mastery: "Sap", with: "str", light: false },
  { name: "Glaive", mastery: "Graze", with: "str", light: false },
  { name: "Greataxe", mastery: "Cleave", with: "str", light: false },
  { name: "Greatsword", mastery: "Graze", with: "str", light: false },
  { name: "Halberd", mastery: "Cleave", with: "str", light: false },
  { name: "Lance", mastery: "Topple", with: "str", light: false },
  { name: "Longsword", mastery: "Sap", with: "str", light: false },
  { name: "Maul", mastery: "Topple", with: "str", light: false },
  { name: "Morningstar", mastery: "Sap", with: "str", light: false },
  { name: "Pike", mastery: "Push", with: "str", light: false },
  { name: "Rapier", mastery: "Vex", with: "either", light: false },
  { name: "Scimitar", mastery: "Nick", with: "either", light: true },
  { name: "Shortsword", mastery: "Vex", with: "either", light: true },
  { name: "Trident", mastery: "Topple", with: "str", light: false },
  { name: "Warhammer", mastery: "Push", with: "str", light: false },
  { name: "War Pick", mastery: "Sap", with: "str", light: false },
  { name: "Whip", mastery: "Slow", with: "either", light: false },
  { name: "Blowgun", mastery: "Vex", with: "dex", light: false },
  { name: "Hand Crossbow", mastery: "Vex", with: "dex", light: true },
  { name: "Heavy Crossbow", mastery: "Push", with: "dex", light: false },
  { name: "Longbow", mastery: "Slow", with: "dex", light: false },
  { name: "Musket", mastery: "Slow", with: "dex", light: false },
  { name: "Pistol", mastery: "Vex", with: "dex", light: false },
];

/** What a mastery did, kept with the attack. */
export interface MasteryDone {
  name: Mastery;
  /** What came of it, a sentence for the player and the narrator. Empty for what only allows another attack. */
  says: string;
  /** Topple: the saving throw it asked for. */
  save?: { dc: number; dice: number[]; bonus: number; success: boolean };
}

/** The book's weapon an attack is made with, by its name: "Longsword +1" is a Longsword. */
export function weaponOf(attack: Pick<Attack, "name">): (typeof WEAPONS)[number] | undefined {
  const name = attack.name.toLowerCase();
  return WEAPONS.filter((w) => new RegExp(`\\b${w.name.toLowerCase()}s?\\b`).test(name)).sort((a, b) => b.name.length - a.name.length)[0];
}

const HEAVY = ["Glaive", "Greataxe", "Greatsword", "Halberd", "Lance", "Maul", "Pike", "Heavy Crossbow", "Longbow"];
const VERSATILE = ["Quarterstaff", "Spear", "Battleaxe", "Longsword", "Trident", "Warhammer", "War Pick"];
const FINESSE = ["Dagger", "Dart", "Rapier", "Scimitar", "Shortsword", "Whip"];
const THROWN = ["Dagger", "Handaxe", "Javelin", "Light Hammer", "Spear", "Dart", "Trident"];
const TWO_HANDED = ["Greatclub", "Light Crossbow", "Shortbow", "Glaive", "Greataxe", "Greatsword", "Halberd", "Lance", "Maul", "Pike", "Heavy Crossbow", "Longbow", "Musket"];
const REACH = ["Glaive", "Halberd", "Lance", "Pike", "Whip"];
/** equipment/weapons/properties/loading, by the Weapons table. A test holds this against it. */
export const LOADING: readonly string[] = ["Light Crossbow", "Blowgun", "Hand Crossbow", "Heavy Crossbow", "Musket", "Pistol"];
/**
 * "You can fire only one piece of ammunition from a Loading weapon when you use an action, a Bonus Action, or a Reaction
 * to fire it, regardless of the number of attacks you can normally make."
 */
export const loads = (attack: Pick<Attack, "name">): boolean => LOADING.includes(weaponOf(attack)?.name ?? "");

/** Whether it is made with a crossbow. */
export const isCrossbow = (attack: Pick<Attack, "name">): boolean => /crossbow/i.test(weaponOf(attack)?.name ?? "");
/** Whether it is made with a Ranged weapon, and not with a Melee weapon that is thrown. */
export const isRangedWeapon = (attack: Pick<Attack, "name" | "reach">): boolean => (weaponOf(attack) ? weaponOf(attack)!.with === "dex" : attack.reach === "ranged");

/** Which of the properties that something may ask for the weapon of an attack has. */
export function propertiesOf(attack: Pick<Attack, "name">): string[] {
  const weapon = weaponOf(attack);
  const name = weapon?.name ?? "";
  // A Versatile weapon swung in both hands counts here as one that takes two.
  const both = TWO_HANDED.includes(name) || (VERSATILE.includes(name) && /\(two hands\)/i.test(attack.name));
  const has: [string, boolean][] = [["Heavy", HEAVY.includes(name)], ["Versatile", VERSATILE.includes(name)], ["Light", weapon?.light === true], ["Finesse", FINESSE.includes(name)], ["Thrown", THROWN.includes(name)], ["Two-Handed", both], ["Reach", REACH.includes(name)], ["Loading", LOADING.includes(name)]];
  return has.flatMap(([property, yes]) => (yes ? [property] : []));
}

const WRITTEN = /\bMastery, (Cleave|Graze|Nick|Push|Sap|Slow|Topple|Vex)\b/;

/** Whether an attack has its mastery written on it. */
export const masteryWritten = (attack: Pick<Attack, "rider">): boolean => WRITTEN.test(attack.rider);

/**
 * The mastery property someone uses with an attack, or nothing.
 *
 * It is written on the attack by the steps that made the sheet. A sheet made
 * another way goes by the kinds of weapon chosen for the class's Weapon
 * Mastery, and by the first weapons on the sheet, as many as the class and
 * level give, while none was ever chosen.
 */
export function masteryOf(sheet: Sheet, attack: Pick<Attack, "name" | "rider">): Mastery | undefined {
  const written = WRITTEN.exec(attack.rider)?.[1];
  if (written) return written as Mastery;
  const weapon = weaponOf(attack);
  const count = masteryCount(sheet.character?.cls ?? "", sheet.character?.level ?? 0);
  if (!weapon || count === 0) return undefined;
  const chosen = classStateOf(sheet)?.picks?.masteries ?? [];
  const kinds = chosen.length > 0 ? chosen.map((id) => id.replace(/^weapon:/, "").replace(/-/g, " ")) : [...new Set((sheet.attacks ?? []).flatMap((a) => weaponOf(a)?.name.toLowerCase() ?? []))].slice(0, count);
  return kinds.includes(weapon.name.toLowerCase()) ? weapon.mastery : undefined;
}

/** The attack's rider without the mastery, which the app sees to. */
export const riderLeft = (rider: string): string => rider.replace(/\s*\bMastery, (?:Cleave|Graze|Nick|Push|Sap|Slow|Topple|Vex): .*$/, "").trim();
/**
 * What of an attack's rider is left for the player to see to after a hit: not the mastery, and not the words that say
 * it is a Warlock's pact weapon (`pactAttack` in src/shared/rulebook-attack.ts), which are in the attack's numbers already.
 */
export const riderOpen = (rider: string): string =>
  riderLeft(rider)
    .replace(/\s*\bPact weapon(?:, made with their Charisma)?(?:, dealing (?:Necrotic|Psychic|Radiant) damage)?\./, "")
    .trim();

type Pacted = Pick<Sheet, "character" | "scores" | "proficiency" | "worn">;

/**
 * Whether an attack is made with the weapon a sheet has as a Warlock's pact weapon
 * (classes/warlock/eldritch-invocation-options/pact-of-the-blade: "a Simple or Martial Melee weapon of your choice").
 * The weapon chosen in the steps is the one. A sheet that names none, as one saved before the steps asked, has it be
 * any Melee weapon, as it was. Whether they have a pact weapon at all is the caller's to ask.
 */
export const pactWeaponIs = (sheet: Pacted, attack: Pick<Attack, "name">): boolean => pactWeaponOf(classStateOf(sheet)?.picks, attack);
/** The same, asked of a class's choices as the steps kept them. */
export function pactWeaponOf(picks: Readonly<Record<string, readonly string[] | undefined>> | undefined, attack: Pick<Attack, "name">): boolean {
  const weapon = weaponOf(attack);
  // A weapon attacked with Dexterity alone is a Ranged one.
  if (!weapon || weapon.with === "dex") return false;
  const chosen = picks?.["pact-weapon"]?.[0];
  return chosen === undefined || chosen.replace(/^weapon:/, "").replace(/-/g, " ") === weapon.name.toLowerCase();
}
/** Whether an attack is made with the pact weapon of a Warlock who has Pact of the Blade. */
export const isPactWeapon = (sheet: Pacted, attack: Pick<Attack, "name">): boolean => (classStateOf(sheet)?.picks?.invocations ?? []).includes("pact-of-the-blade") && pactWeaponIs(sheet, attack);

/** The ability modifier an attack with a weapon is made with. */
export function modifierWith(sheet: Sheet, attack: Pick<Attack, "name">): number {
  const [str, dex] = [abilityModifier(sheet.scores.str), abilityModifier(sheet.scores.dex)];
  const how = weaponOf(attack)?.with ?? "either";
  // classes/monk/monk-class-features/level-1-martial-arts: Dexterity in place of Strength.
  if (classKeyOf(sheet.character?.cls) === "monk") return Math.max(str, dex);
  const own = how === "either" ? Math.max(str, dex) : how === "dex" ? dex : str;
  // "You can use your Charisma modifier for the attack and damage rolls instead of using Strength or Dexterity."
  return isPactWeapon(sheet, attack) ? Math.max(own, abilityModifier(sheet.scores.cha)) : own;
}

/** classes/fighter/fighter-class-features/level-9-tactical-master: Push, Sap or Slow in place of the weapon's own. */
export const canSwap = (sheet: Sheet): boolean => classKeyOf(sheet.character?.cls) === "fighter" && (sheet.character?.level ?? 0) >= 9;
export const SWAPS: readonly Mastery[] = ["Push", "Sap", "Slow"];
