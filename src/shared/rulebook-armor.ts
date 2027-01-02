// What a character wears, and what follows from it (docs/rulebook.md R71).
//
// equipment/armor: "If the table shows a Strength score in the Strength
// column for an armor type, that armor reduces the wearer's speed by 10 feet
// unless the wearer has a Strength score equal to or higher than the listed
// score." "If the table shows "Disadvantage" in the Stealth column for an
// armor type, the wearer has Disadvantage on Dexterity (Stealth) checks."
//
// equipment/armor/armor-training: "A character's class and other features
// determine the character's armor training. A monster has training with any
// armor in its stat block." "If you wear Light, Medium, or Heavy armor and
// lack training with it, you have Disadvantage on any D20 Test that involves
// Strength or Dexterity, and you can't cast spells." "You gain the Armor
// Class benefit of a Shield only if you have training with it."
//
// Pure, and it brings in nothing but the names of the classes and what each gives somebody who began with another
// (rulebook-multi.ts): a sheet's checks are planned with it (rulebook-play.ts), so it must not need them. The table and each class's
// training are held against the book's own by tests/unit/rulebook-armor.test.ts.

import type { ClassKey } from "./rulebook-classkeys.ts";
import { OTHER_TRAITS, classLevel, keyOfClass, partsOf } from "./rulebook-multi.ts";

export type ArmorKind = "light" | "medium" | "heavy";

export interface ArmorLine {
  /** As the book's table names it: "Chain Mail". */
  name: string;
  kind: ArmorKind;
  /** The Armor Class column: the number, whether the Dexterity modifier is added, and the most of it that counts. */
  base: number;
  dex: boolean;
  dexMax: number | null;
  /** The Strength column: 0 for none. */
  strength: number;
  /** The Stealth column says Disadvantage. */
  stealth: boolean;
}

const line = (name: string, kind: ArmorKind, base: number, dexMax: number | null | "none", strength = 0, stealth = false): ArmorLine => ({
  name,
  kind,
  base,
  dex: dexMax !== "none",
  dexMax: dexMax === "none" ? null : dexMax,
  strength,
  stealth,
});

/** The Armor table (equipment/armor), in its order. */
export const ARMOR: readonly ArmorLine[] = [
  line("Padded Armor", "light", 11, null, 0, true),
  line("Leather Armor", "light", 11, null),
  line("Studded Leather Armor", "light", 12, null),
  line("Hide Armor", "medium", 12, 2),
  line("Chain Shirt", "medium", 13, 2),
  line("Scale Mail", "medium", 14, 2, 0, true),
  line("Breastplate", "medium", 14, 2),
  line("Half Plate Armor", "medium", 15, 2, 0, true),
  line("Ring Mail", "heavy", 14, "none", 0, true),
  line("Chain Mail", "heavy", 16, "none", 13, true),
  line("Splint Armor", "heavy", 17, "none", 15, true),
  line("Plate Armor", "heavy", 18, "none", 15, true),
];

/** A Shield's "+2". */
export const SHIELD_BONUS = 2;

export const KIND_NAME: Readonly<Record<ArmorKind, string>> = { light: "Light armor", medium: "Medium armor", heavy: "Heavy armor" };

export interface Training {
  light: boolean;
  medium: boolean;
  heavy: boolean;
  shield: boolean;
}

const trained = (light: boolean, medium: boolean, heavy: boolean, shield: boolean): Training => ({ light, medium, heavy, shield });
const ALL = trained(true, true, true, true);

/** Each class's "Armor Training" line (its Core Traits table). */
export const CLASS_TRAINING: Readonly<Record<string, Training>> = {
  barbarian: trained(true, true, false, true),
  bard: trained(true, false, false, false),
  cleric: trained(true, true, false, true),
  druid: trained(true, false, false, true),
  fighter: ALL,
  monk: trained(false, false, false, false),
  paladin: ALL,
  ranger: trained(true, true, false, true),
  rogue: trained(true, false, false, false),
  sorcerer: trained(false, false, false, false),
  warlock: trained(true, false, false, false),
  wizard: trained(false, false, false, false),
};

/** What someone wears: the armour by its name in the table ("" for none), and whether they carry a Shield. */
export interface Worn {
  armor: string;
  shield: boolean;
}

/** The little of a sheet's character this needs: the class, and the choices of the steps where they were kept. */
export interface WearerClass {
  cls: string;
  choices?: { picks?: Readonly<Record<string, readonly string[] | undefined>>; feats?: Readonly<Partial<Record<string, { id: string }>>> } | null;
  level?: number;
  /** The further classes they have levels in (rulebook-multi.ts). */
  also?: readonly WearerClass[];
  /** The feats of their world's own, for the armour training one taken with a level gives (rulebook-own-feat.ts). */
  ownFeats?: readonly { id: string; features: readonly unknown[] }[];
  /** The subclass of their world's own, for the armour training it gives and an Armor Class of its own with no armour on (rulebook-subclass.ts). */
  own?: { cls: string; features: readonly { level: number; name: string; gives?: { armor?: readonly (keyof Training)[]; lighter?: boolean; unarmored?: readonly Unarmored[] } }[] };
}
type Unarmored = "str" | "dex" | "con" | "int" | "wis" | "cha";

/** The little of a sheet this needs. */
export interface Wearer {
  scores: { str: number; dex: number; con: number; int?: number; wis: number; cha: number };
  character?: WearerClass | null;
  worn?: Worn;
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export const armorNamed = (name: string): ArmorLine | undefined => (name.trim() === "" ? undefined : ARMOR.find((a) => same(a.name, name)));

/**
 * How much of a thing acid and rust can eat before nothing is left of it (docs/rulebook.md R226). Armor "is destroyed if
 * the penalty reduces its AC to 10", so Chain Mail holds out 6 times; a weapon "is destroyed if the penalty reaches −5".
 */
export const holdsOut = (thing: string): number => (armorNamed(thing)?.base ?? 15) - 10;
/**
 * What `amount` off in all comes to: how much is off the one they have now, and whether there is nothing left of it. What
 * is more than one of its kind holds out is off the next one they came by.
 */
export function eatenTo(thing: string, amount: number): { by: number; gone: boolean } {
  const had = Math.max(0, -amount);
  const whole = holdsOut(thing);
  const gone = had > 0 && had % whole === 0;
  return { by: gone ? whole : had % whole, gone };
}

/** Checks what came from outside and puts it in shape, or says in plain words what is wrong with it. */
export function readWorn(raw: unknown): { worn: Worn | undefined } | { problem: string } {
  if (raw === undefined || raw === null) return { worn: undefined };
  const r = (typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = typeof r.armor === "string" ? r.armor.trim() : "";
  const found = armorNamed(name);
  if (name !== "" && !found) return { problem: `"${name}" is not in the rule book's Armor table.` };
  return { worn: { armor: found?.name ?? "", shield: r.shield === true } };
}

/**
 * Their armor training. A character has their class's, and what a choice of
 * the class adds: a Cleric's Divine Order ("Protector. Trained for battle,
 * you gain proficiency with Martial weapons and training with Heavy armor")
 * and a Druid's Primal Order ("Warden. Trained for battle, you gain
 * proficiency with Martial weapons and training with Medium armor"). Anyone
 * else is trained with whatever they wear: "A monster has training with any
 * armor in its stat block", and a sheet filled in by hand names no class to ask.
 */
export function trainingOf(who: Pick<Wearer, "character">): Training {
  const own = CLASS_TRAINING[keyOfClass(who.character?.cls)];
  if (!own) return ALL;
  const out = { ...own };
  partsOf(who.character!).forEach((c, i) => {
    const key = keyOfClass(c.cls);
    const order = c.choices?.picks?.order ?? [];
    // "you gain only some of the new class's starting proficiencies".
    if (i > 0) for (const [kind, has] of Object.entries(OTHER_TRAITS[key as ClassKey]?.armor ?? {})) if (has) out[kind as keyof Training] = true;
    if (key === "cleric" && order.includes("protector")) out.heavy = true;
    if (key === "druid" && order.includes("warden")) out.medium = true;
  });
  for (const f of [...ownGifts(who), ...featGifts(who.character)]) for (const kind of f.gives?.armor ?? []) out[kind] = true;
  return out;
}

/** What the feats of their world's own that they took with a level give, as the files have it: this file is read before the one that knows a feat. */
const featGifts = (c: WearerClass | null | undefined): { name?: string; gives?: { armor?: readonly (keyof Training)[]; lighter?: boolean } }[] => (c ? partsOf(c).flatMap(featGiftsOf) : []);
const featGiftsOf = (c: WearerClass): { name?: string; gives?: { armor?: readonly (keyof Training)[]; lighter?: boolean } }[] =>
  Object.entries(c?.choices?.feats ?? {}).flatMap(([at, taken]) => (Number(at) <= (c?.level ?? 0) ? ((c?.ownFeats?.find((f) => taken?.id === `own-feat:${f.id}`)?.features ?? []) as { name?: string; gives?: { armor?: readonly (keyof Training)[]; lighter?: boolean } }[]) : []));

/** The features a subclass of their world's own has brought them. */
const ownGifts = (who: Pick<Wearer, "character">): NonNullable<WearerClass["own"]>["features"] =>
  who.character ? partsOf(who.character).flatMap((c) => (c.own?.cls === keyOfClass(c.cls) && (c.level ?? 0) >= 3 ? c.own.features.filter((f) => f.level <= (c.level ?? 0)) : [])) : [];

/** Whether they have a class, as the one they began with or another. A sheet may name one and no level. */
const has = (who: Pick<Wearer, "character">, key: ClassKey): boolean => keyOfClass(who.character?.cls) === key || classLevel(who.character, key) > 0;

/** Whether their sheet says they wear armour or carry a Shield. */
export const clad = (who: Pick<Wearer, "worn">): boolean => !!who.worn && (who.worn.shield || armorNamed(who.worn.armor) !== undefined);

/** What they wear, in words: "Chain Mail and a Shield", "a Shield", "no armor". */
export function wornWords(worn: Worn): string {
  const armor = armorNamed(worn.armor);
  return armor ? `${armor.name}${worn.shield ? " and a Shield" : ""}` : worn.shield ? "a Shield" : "no armor";
}

export interface Hinders {
  /** Why any D20 Test with Strength or Dexterity has Disadvantage, and no spell is cast: armour worn without training. "" for none. */
  untrained: string;
  /** Why a Dexterity (Stealth) check has Disadvantage: the armour's own line. "" for none. */
  stealth: string;
  /** Feet off their Speed: armour that asks for more Strength than they have. */
  slower: number;
  /** Why, in words. "" for none. */
  slowerWhy: string;
  /** They wear Heavy armor, by its name: no Rage is entered in it. "" for none. */
  heavy: string;
}

const NONE: Hinders = { untrained: "", stealth: "", slower: 0, slowerWhy: "", heavy: "" };

/** What the armour they wear costs them. A sheet that does not say what is worn costs nothing. */
export function hindersOf(who: Wearer): Hinders {
  const armor = who.worn ? armorNamed(who.worn.armor) : undefined;
  if (!armor) return NONE;
  const weak = armor.strength > 0 && who.scores.str < armor.strength;
  return {
    untrained: trainingOf(who)[armor.kind] ? "" : `${armor.name} without training with ${KIND_NAME[armor.kind]}`,
    stealth: armor.stealth ? `${armor.name}: Disadvantage on Dexterity (Stealth) checks.` : "",
    slower: weak ? 10 : 0,
    slowerWhy: weak ? `${armor.name} asks for Strength ${armor.strength}: their Speed is 10 feet less in it.` : "",
    heavy: armor.kind === "heavy" ? armor.name : "",
  };
}

/**
 * classes/monk/monk-class-features/level-1-martial-arts: "You gain the
 * following benefits while you are unarmed or wielding only Monk weapons and
 * you aren't wearing armor or wielding a Shield." What a Monk's sheet says
 * they wear that ends them, in words: "Leather Armor", "a Shield". "" for
 * none of it, for anyone else, and for a sheet that does not say what is worn.
 */
export function martialArtsEnded(who: Pick<Wearer, "character" | "worn">): string {
  if (!has(who, "monk") || !who.worn) return "";
  return armorNamed(who.worn.armor) || who.worn.shield ? wornWords(who.worn) : "";
}

/** What the armour they wear costs them, a sentence each, for a sheet's page. */
export function costWords(who: Wearer): string[] {
  const costs = hindersOf(who);
  return [
    costs.untrained ? `They lack training with it: Disadvantage on every roll made with Strength or Dexterity, and no spells.` : "",
    costs.stealth ? "Disadvantage on Dexterity (Stealth) checks." : "",
    costs.slowerWhy,
    costs.heavy && has(who, "barbarian") ? "No Rage is entered in Heavy armor." : "",
    martialArtsEnded(who) ? "No Martial Arts in armor or with a Shield: their Unarmed Strike is the one everyone has, and none is made as a Bonus Action." : "",
  ].filter((s) => s !== "");
}

/** The Armor Class column as the book prints it: "13 + Dex modifier (max 2)". */
export const columnWords = (a: ArmorLine): string => `${a.base}${a.dex ? ` + Dex modifier${a.dexMax === null ? "" : ` (max ${a.dexMax})`}` : ""}`;

/** Whether a D20 Test with this ability is one "that involves Strength or Dexterity". */
export const strOrDex = (ability: string): boolean => ability === "str" || ability === "dex";

const mod = (score: number): number => Math.floor((score - 10) / 2);
const ABILITY: Readonly<Record<Unarmored, string>> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

export interface ArmorClassOf {
  ac: number;
  /** How it comes about, a line each. */
  why: string[];
}

/**
 * Armor Class from what is worn. In armour: its own line, with no more of
 * the Dexterity modifier than the line allows, and 1 more for the Defense
 * style. In none: 10 plus the Dexterity modifier, or a class's own way where
 * it is higher (a Barbarian's and a Monk's Unarmored Defense, a Draconic
 * Sorcerer's Draconic Resilience). A Shield adds 2 for those trained with
 * it, and takes a Monk's Unarmored Defense away. "If you have multiple ways
 * to calculate your Armor Class, you can benefit from only one at a time":
 * the best of them stands.
 */
export function armorClassOf(who: Wearer, worn: Worn, opts: { defense?: boolean; draconic?: boolean } = {}): ArmorClassOf {
  const armor = armorNamed(worn.armor);
  const dex = mod(who.scores.dex);
  const why: string[] = [];
  let ac: number;
  if (armor) {
    const light = armor.kind === "medium" && dex > 2 ? [...ownGifts(who), ...featGifts(who.character)].find((f) => f.gives?.lighter) : undefined;
    const most = light ? 3 : armor.dexMax;
    const counted = armor.dex ? (most === null ? dex : Math.min(dex, most)) : 0;
    ac = armor.base + counted;
    why.push(`${armor.name}: ${armor.base}${armor.dex ? ` and the Dexterity modifier${most === null ? "" : `, ${most} at most`}` : ""}.${light ? ` ${light.name ?? "A feat"} has it so.` : ""}`);
    if (opts.defense) {
      ac += 1;
      why.push("The Defense style: 1 more in armor.");
    }
  } else {
    ac = 10 + dex;
    let how = "No armor: 10 and the Dexterity modifier.";
    const ways: [boolean, number, string][] = [
      [has(who, "barbarian"), 10 + dex + mod(who.scores.con), "Unarmored Defense: 10 and the Dexterity and Constitution modifiers."],
      [has(who, "monk") && !worn.shield, 10 + dex + mod(who.scores.wis), "Unarmored Defense: 10 and the Dexterity and Wisdom modifiers."],
      [has(who, "sorcerer") && opts.draconic === true, 10 + dex + mod(who.scores.cha), "Draconic Resilience: 10 and the Dexterity and Charisma modifiers."],
      ...ownGifts(who).flatMap((f): [boolean, number, string][] =>
        f.gives?.unarmored ? [[!worn.shield, 10 + f.gives.unarmored.reduce((t, a) => t + mod(who.scores[a] ?? 10), 0), `${f.name}: 10 and the ${f.gives.unarmored.map((a) => ABILITY[a]).join(" and ")} modifiers.`]] : [],
      ),
    ];
    for (const [has, n, words] of ways) {
      if (has && n > ac) {
        ac = n;
        how = words;
      }
    }
    why.push(how);
    if (has(who, "monk") && worn.shield) why.push("A Monk's Unarmored Defense does not count while a Shield is carried.");
  }
  if (worn.shield) {
    if (trainingOf(who).shield) {
      ac += SHIELD_BONUS;
      why.push(`A Shield: ${SHIELD_BONUS} more.`);
    } else {
      why.push("A Shield adds nothing without training with it.");
    }
  }
  return { ac, why };
}
