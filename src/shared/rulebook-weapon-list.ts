// Choosing the weapons someone has the mastery of: the rule book's weapons as
// one list by the kinds its Weapons table has, each with its damage, how it is
// held, whether it is Light, and what its mastery does. Pure: the page draws it.

import { ATTACK_RIDER_MOST, type Attack } from "./rulebook-attack.ts";
import type { Character } from "./rulebook-levels.ts";
import { riderLeft, weaponOf } from "./rulebook-mastery.ts";
import { MASTERY_WORDS, type Picks } from "./rulebook-picks.ts";
import type { Sheet } from "./rulebook-play.ts";
import type { WeaponEntry } from "./rulebook.ts";

const property = (w: Pick<WeaponEntry, "properties">, name: string): string | undefined => w.properties.find((p) => p.startsWith(name));

export const isLight = (w: Pick<WeaponEntry, "properties">): boolean => property(w, "Light") !== undefined;

/** How many hands a weapon is held in: "either" for a Versatile one. */
export function handsOf(w: Pick<WeaponEntry, "properties">): "one" | "two" | "either" {
  if (property(w, "Two-Handed")) return "two";
  return property(w, "Versatile") ? "either" : "one";
}

/** "One", "Two (unless mounted)", "One or two". */
export function handsWords(w: Pick<WeaponEntry, "properties">): string {
  const hands = handsOf(w);
  if (hands === "two") return `Two${property(w, "Two-Handed")!.slice("Two-Handed".length)}`;
  return hands === "either" ? "One or two" : "One";
}

/** "1d8 Slashing", or "1d8 Slashing, 1d10 in two hands" for a Versatile weapon. */
export function damageWords(w: Pick<WeaponEntry, "damage" | "properties">): string {
  const two = /\((\d+d\d+)\)/.exec(property(w, "Versatile") ?? "")?.[1];
  return two ? `${w.damage}, ${two} in two hands` : w.damage;
}

/** The properties the list has no words of its own for: everything but Light, Two-Handed and Versatile. */
export const otherProperties = (w: Pick<WeaponEntry, "properties">): string[] => w.properties.filter((p) => !/^(?:Light|Two-Handed|Versatile)\b/.test(p));

export interface WeaponFilter {
  /** Part of a name, as typed. Empty for every name. */
  find?: string;
  /** A mastery property, or empty for all eight. */
  mastery?: string;
  /** How it is held: "one" and "two" both show a Versatile weapon, which is held either way. */
  held?: "" | "light" | "one" | "two";
  /** Only the weapons with these ids. Left out for all of them. */
  among?: readonly string[];
}

/** The weapons as the list sets them out: by the table's kinds, in the table's order, and by name within a kind. A kind with nothing left is left out. */
export function weaponGroups(weapons: readonly WeaponEntry[], filter: WeaponFilter = {}): { category: string; weapons: WeaponEntry[] }[] {
  const find = (filter.find ?? "").trim().toLowerCase();
  const fits = (w: WeaponEntry): boolean =>
    w.name.toLowerCase().includes(find) &&
    (!filter.mastery || w.mastery === filter.mastery) &&
    (!filter.held || (filter.held === "light" ? isLight(w) : [filter.held, "either"].includes(handsOf(w)))) &&
    (!filter.among || filter.among.includes(w.id));
  return [...new Set(weapons.map((w) => w.category))]
    .map((category) => ({ category, weapons: weapons.filter((w) => w.category === category && fits(w)).sort((a, b) => a.name.localeCompare(b.name)) }))
    .filter((g) => g.weapons.length > 0);
}

/** The ids of the weapons a character has chosen the mastery of, however their sheet was made. */
export const masteriesChosen = (character: Character): string[] => character.choices?.picks.masteries ?? character.masteries ?? [];

/**
 * A sheet's character and attacks with these weapons chosen in place of the
 * ones before. The mastery is written on each attack made with one of them,
 * as the steps write it, and taken off every other.
 */
export function withMasteries(sheet: { character: Character; attacks: readonly Attack[] }, ids: readonly string[], weapons: readonly WeaponEntry[], /** The weapons another class of theirs has the mastery of: what is written for those stays. */ others: readonly string[] = []): { character: Character; attacks: Attack[] } {
  const { masteries: _before, ...rest } = sheet.character;
  let character: Character;
  if (rest.choices) {
    const picks: Picks = { ...rest.choices.picks };
    if (ids.length > 0) picks.masteries = [...ids];
    else delete picks.masteries;
    character = { ...rest, choices: { ...rest.choices, picks } };
  } else {
    character = ids.length > 0 ? { ...rest, masteries: [...ids] } : rest;
  }
  const attacks = sheet.attacks.map((attack) => {
    const name = weaponOf(attack)?.name;
    const plain = riderLeft(attack.rider);
    const chosen = weapons.find((w) => w.name === name && (ids.includes(w.id) || others.includes(w.id)));
    const rider = chosen ? `${plain} Mastery, ${chosen.mastery}: ${MASTERY_WORDS[chosen.mastery] ?? ""}`.trim() : plain;
    // With no room left on the attack the choice itself still says it (masteryOf).
    return { ...attack, rider: rider.length > ATTACK_RIDER_MOST ? plain : rider };
  });
  return { character, attacks };
}

/** While none is chosen, the kinds of weapon whose mastery counts: the first on the sheet, as many as the class and level give. */
export const firstKinds = (sheet: Pick<Sheet, "attacks">, count: number): string[] => [...new Set((sheet.attacks ?? []).flatMap((a) => weaponOf(a)?.name ?? []))].slice(0, count);
