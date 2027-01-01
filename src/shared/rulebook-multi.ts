// Playing by the rule book: levels in more than one class (docs/rulebook.md R205).
//
// character-creation/multiclassing: "you have the option of gaining a level in a new class whenever you advance in level
// instead of gaining a level in your current class."
//
// A sheet keeps the class a character began with where it always was, `cls` and `level`, and the level there is the
// level in that class. Every further class stands beside it in `also`, each with its own level and its own choices, so a
// sheet of one class is the sheet it was. Whatever asks about one class is handed a character of that class alone
// (`partsOf`), and whatever goes by the whole character asks `totalLevel`.
//
// Nothing of the rule book's other files is loaded here but the names of the classes: almost every one of them reads
// this, some of them while they are themselves being loaded.

import { CLASS_KEYS, type ClassKey } from "./rulebook-classkeys.ts";

type Six = "str" | "dex" | "con" | "int" | "wis" | "cha";

/** The little of a character this needs. */
export interface Classed {
  cls: string;
  level?: number;
  also?: readonly Classed[];
  /** The subclass of their world's own in that class, for whether it casts spells. */
  own?: { cls: string; casting?: unknown };
  /** One class of several, seen by itself (`partsOf`): the level of the whole character. Never saved. */
  total?: number;
  /** Which class each character level was taken in, lowest first, by the class's key. */
  order?: readonly string[];
}

/** "class:rogue", "Rogue" and "rogue" are all "rogue". */
export const keyOfClass = (cls: string | null | undefined): string => (cls ?? "").trim().toLowerCase().replace(/^class:/, "");

/** Whether they have levels in more than one class. */
export const isMulti = (c: Classed | null | undefined): boolean => (c?.also?.length ?? 0) > 0;

/** "your total character level, not your level in a particular class". */
export const totalLevel = (c: Classed | null | undefined): number => (c ? (c.total ?? (c.level ?? 0) + (c.also ?? []).reduce((n, o) => n + (o.level ?? 0), 0)) : 0);

/** Their level in one class: 0 for none. */
export const classLevel = (c: Classed | null | undefined, key: ClassKey): number => (!c ? 0 : keyOfClass(c.cls) === key ? (c.level ?? 0) : (c.also?.find((o) => keyOfClass(o.cls) === key)?.level ?? 0));

/**
 * One character of one class for each class they have, the one they began with first. Only the first has the background,
 * the species and what comes of them. A character of one class is handed back as they are.
 */
export function partsOf<C extends { cls: string; also?: readonly Classed[]; order?: readonly string[] }>(c: C): C[] {
  if (!c.also || c.also.length === 0) return [c];
  const { also, order: _order, ...first } = c;
  const total = totalLevel(c as Classed);
  return [{ ...first, total } as unknown as C, ...also.map((o) => ({ total, background: null, species: null, ...(("ownFeats" in c && c.ownFeats) ? { ownFeats: c.ownFeats } : {}), ...o }) as unknown as C)];
}

/** Them as one of that class alone, or nothing when they have no level in it. */
export const partOf = <C extends { cls: string; also?: readonly Classed[]; order?: readonly string[] }>(c: C | null | undefined, cls: string): C | undefined => (c ? partsOf(c).find((p) => keyOfClass(p.cls) === keyOfClass(cls)) : undefined);

/** What a class beside the first keeps, and nothing that is the whole character's. */
const WHOLE = ["background", "species", "kin", "born", "bornAt", "ground", "ownFeats", "also", "order", "total"] as const;
const otherOf = (part: Classed): Classed => Object.fromEntries(Object.entries(part).filter(([k]) => !(WHOLE as readonly string[]).includes(k))) as unknown as Classed;

/** The character with one class as it stands in `part`: one they have is replaced, and a new one joins the others. */
export function withPart<C extends Classed>(c: C, part: Classed & Partial<C>): C {
  const key = keyOfClass(part.cls);
  const order = orderOf(c);
  const had = classLevel(c, key as ClassKey);
  const now = part.level ?? 0;
  const moved = now >= had ? [...order, ...Array.from({ length: now - had }, () => key)] : dropped(order, key, had - now);
  if (keyOfClass(c.cls) === key) {
    const next = { ...part } as Classed;
    delete next.also;
    delete next.order;
    delete next.total;
    return (isMulti(c) ? { ...next, also: c.also, order: moved } : next) as unknown as C;
  }
  const also = c.also ?? [];
  const at = also.findIndex((o) => keyOfClass(o.cls) === key);
  const mine = otherOf(part);
  return { ...c, also: at < 0 ? [...also, mine] : also.map((o, i) => (i === at ? mine : o)), order: moved };
}
const dropped = (order: readonly string[], key: string, count: number): string[] => {
  const out = [...order];
  for (let n = 0; n < count; n += 1) out.splice(out.lastIndexOf(key), 1);
  return out;
};

/** The class of each character level, lowest first. Where it is not kept, or does not add up, the first class comes first and the others after it. */
export function orderOf(c: Classed): string[] {
  const parts = [c, ...(c.also ?? [])];
  const plain = parts.flatMap((p) => Array.from({ length: p.level ?? 0 }, () => keyOfClass(p.cls)));
  const kept = c.order ?? [];
  const fits = kept.length === plain.length && kept[0] === plain[0] && parts.every((p) => kept.filter((k) => k === keyOfClass(p.cls)).length === (p.level ?? 0));
  return fits ? [...kept] : plain;
}

/** The character level at which they reached a level of one class. */
export function reachedAt(order: readonly string[], key: string, level: number): number {
  let seen = 0;
  for (let i = 0; i < order.length; i += 1) if (order[i] === key && (seen += 1) === level) return i + 1;
  return order.length + Math.max(1, level - seen);
}

const word = (key: string): string => key.charAt(0).toUpperCase() + key.slice(1);

/** "Level 5 Fighter" for one class, and "Level 5, Fighter 3 and Rogue 2" for more. */
export function levelWords(c: Classed): string {
  const parts = [c, ...(c.also ?? [])].map((p) => ({ name: word(keyOfClass(p.cls)), level: p.level ?? 0 }));
  if (parts.length === 1) return `Level ${parts[0]!.level} ${parts[0]!.name}`;
  const each = parts.map((p) => `${p.name} ${p.level}`);
  return `Level ${totalLevel(c)}, ${each.slice(0, -1).join(", ")} and ${each.at(-1)}`;
}

// ---- who may take a level in which class -----------------------------------------------------------

/** Each class's "Primary Ability" line. `any`: one of them is enough, as the Fighter's "Strength or Dexterity" has it. */
export const PRIMARY: Readonly<Record<ClassKey, { among: readonly Six[]; any?: true }>> = {
  barbarian: { among: ["str"] },
  bard: { among: ["cha"] },
  cleric: { among: ["wis"] },
  druid: { among: ["wis"] },
  fighter: { among: ["str", "dex"], any: true },
  monk: { among: ["dex", "wis"] },
  paladin: { among: ["str", "cha"] },
  ranger: { among: ["dex", "wis"] },
  rogue: { among: ["dex"] },
  sorcerer: { among: ["cha"] },
  warlock: { among: ["cha"] },
  wizard: { among: ["int"] },
};
/** "a score of at least 13 in the primary ability of the new class and your current classes". */
export const MULTI_SCORE = 13;
const SCORE_NAME: Readonly<Record<Six, string>> = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

/** Whether the scores reach what a class asks of anyone who mixes it with another. */
const reaches = (scores: Readonly<Record<Six, number>>, key: ClassKey): boolean => {
  const { among, any } = PRIMARY[key];
  return any ? among.some((a) => scores[a] >= MULTI_SCORE) : among.every((a) => scores[a] >= MULTI_SCORE);
};
/** "Dexterity and Wisdom". */
export const primaryWords = (key: ClassKey): string => PRIMARY[key].among.map((a) => SCORE_NAME[a]).join(PRIMARY[key].any ? " or " : " and ");

/** Why they cannot take a first level in a class, or nothing when they can. */
export function multiWhy(c: Classed, scores: Readonly<Record<Six, number>>, cls: string): string {
  const key = CLASS_KEYS.find((k) => k === keyOfClass(cls));
  if (!key) return "That is no class of the rule book.";
  if (classLevel(c, key) > 0) return "";
  const short = [key, ...[c, ...(c.also ?? [])].map((p) => keyOfClass(p.cls) as ClassKey)].filter((k) => PRIMARY[k] && !reaches(scores, k));
  return short.length === 0 ? "" : `It takes ${short.map((k) => `${primaryWords(k)} of ${MULTI_SCORE} or more for ${/^[aeiou]/.test(k) ? "an" : "a"} ${word(k)}`).join(", and ")}.`;
}

// ---- what a class gives somebody who did not begin with it -------------------------------------------

export interface OtherTraits {
  /** The traits as the class's table would print them, for what reads a class's table. */
  skills: string;
  weapons: string;
  tools: string;
  armor: { light: boolean; medium: boolean; heavy: boolean; shield: boolean };
}
const armor = (light: boolean, medium: boolean, shield: boolean): OtherTraits["armor"] => ({ light, medium, heavy: false, shield });
const MARTIAL = "Martial weapons";

/**
 * classes/<class>/becoming-a-<class>/as-a-multiclass-character: what of a class's Core Traits somebody gains with their
 * first level in it. Each gives its Hit Point Die besides, and none gives a saving throw or anything to start out with.
 * `skills`: "list" for one of the class's own list, "any" for any one.
 */
export const OTHER_TRAITS: Readonly<Record<ClassKey, OtherTraits & { skills: "" | "list" | "any" }>> = {
  barbarian: { skills: "", weapons: MARTIAL, tools: "", armor: armor(false, false, true) },
  bard: { skills: "any", weapons: "", tools: "Choose 1 Musical Instrument", armor: armor(true, false, false) },
  cleric: { skills: "", weapons: "", tools: "", armor: armor(true, true, true) },
  druid: { skills: "", weapons: "", tools: "", armor: armor(true, false, true) },
  fighter: { skills: "", weapons: MARTIAL, tools: "", armor: armor(true, true, true) },
  monk: { skills: "", weapons: "", tools: "", armor: armor(false, false, false) },
  paladin: { skills: "", weapons: MARTIAL, tools: "", armor: armor(true, true, true) },
  ranger: { skills: "list", weapons: MARTIAL, tools: "", armor: armor(true, true, true) },
  rogue: { skills: "list", weapons: "", tools: "Thieves' Tools", armor: armor(true, false, false) },
  sorcerer: { skills: "", weapons: "", tools: "", armor: armor(false, false, false) },
  warlock: { skills: "", weapons: "", tools: "", armor: armor(true, false, false) },
  wizard: { skills: "", weapons: "", tools: "", armor: armor(false, false, false) },
};

/** "Brings training with Light armor and Shields, one more skill." for a class that is not theirs yet. */
export function otherWords(key: ClassKey): string {
  const t = OTHER_TRAITS[key];
  const armors = [t.armor.light ? "Light" : "", t.armor.medium ? "Medium" : ""].filter(Boolean);
  const wears = [armors.length > 0 ? `${armors.join(" and ")} armor` : "", t.armor.shield ? "Shields" : ""].filter(Boolean);
  const brings = [
    ...(wears.length > 0 ? [`training with ${wears.join(" and ")}`] : []),
    ...(t.weapons ? ["proficiency with Martial weapons"] : []),
    ...(t.skills ? ["one more skill"] : []),
    ...(t.tools ? [t.tools.startsWith("Choose") ? "a musical instrument" : t.tools] : []),
  ];
  return brings.length === 0 ? "It brings no training in armor or weapons." : `It brings ${brings.join(", ")}, and no saving throws.`;
}

/**
 * A class of the book as it reads for somebody who began with another: its Core Traits hold only what they gain. So what
 * asks a class of the book its questions asks the right ones of them.
 */
export function asOther<E extends { id: string; coreTraits: Record<string, string> }>(cls: E): E {
  const key = keyOfClass(cls.id) as ClassKey;
  const t = OTHER_TRAITS[key];
  if (!t) return cls;
  const list = (cls.coreTraits["Skill Proficiencies"] ?? "").replace(/^Choose (?:any )?\w+/i, "");
  return {
    ...cls,
    coreTraits: {
      ...cls.coreTraits,
      "Saving Throw Proficiencies": "",
      // None of the list now, and room for what a later level adds from it.
      "Skill Proficiencies": t.skills === "any" ? "Choose any 1 skill" : t.skills === "list" ? `Choose 1${list}` : /^:/.test(list) ? `Choose 0${list}` : "",
      "Weapon Proficiencies": t.weapons,
      "Tool Proficiencies": t.tools,
      "Starting Equipment": "",
    },
  };
}

/**
 * The spell slots of somebody with the Spellcasting feature from more than one class go by this level, or 0 when only
 * one class or none gives it. `own`: a subclass of their world's own that casts counts too, with a third of the levels
 * in its class rounded down, as it has a third of a full caster's slots by itself.
 */
export function slotLevel(c: Classed | null | undefined, own = false): number {
  if (!c) return 0;
  const full = ["bard", "cleric", "druid", "sorcerer", "wizard"] as const;
  const half = ["paladin", "ranger"] as const;
  const levels = [...full.map((k) => classLevel(c, k)), ...half.map((k) => Math.ceil(classLevel(c, k) / 2))].filter((n) => n > 0);
  if (own) levels.push(...[c, ...(c.also ?? [])].flatMap((p) => (p.own?.casting && (p.level ?? 0) >= 3 ? [Math.floor(p.level! / 3)] : [])));
  return levels.length > 1 ? levels.reduce((a, b) => a + b, 0) : 0;
}
