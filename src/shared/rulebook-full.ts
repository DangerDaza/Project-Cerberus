// Playing by the rule book, the Full way: what a fight needs to know about a
// person on top of a Light sheet. Shared by the server and the screen.
// Nothing here touches a world, and nothing here rolls.
//
// Every number is one the rule book gives or one worked out by a rule of the
// book's, named beside it by its section.

import type { ArmorEntry, ClassEntry, CreatureEntry, SpeciesEntry } from "./rulebook.ts";
import { BOOK_CONDITIONS, abilityModifier, signed, type Sheet } from "./rulebook-play.ts";
import { hindersOf } from "./rulebook-armor.ts";
import { turnsSays } from "./rulebook-curses.ts";
import { goneSays, type Gone } from "./rulebook-remains.ts";
import { DARKVISION_HIGH, darkvisionWords, readDarkvision, type Darkvision } from "./rulebook-lit.ts";

// ---- damage types -----------------------------------------------------------------

/** rules-glossary/rules-definitions/damage-types: the thirteen, in the book's order. */
export const DAMAGE_TYPES = [
  "Acid",
  "Bludgeoning",
  "Cold",
  "Fire",
  "Force",
  "Lightning",
  "Necrotic",
  "Piercing",
  "Poison",
  "Psychic",
  "Radiant",
  "Slashing",
  "Thunder",
] as const;

export type DamageType = (typeof DAMAGE_TYPES)[number];

/** A damage type by its name, however it is capitalised. "Poisoned" is a condition and not one of them. */
export function damageTypeFrom(text: string): DamageType | undefined {
  const wanted = text.trim().toLowerCase();
  return DAMAGE_TYPES.find((t) => t.toLowerCase() === wanted);
}

/** The damage types named in a line such as "Fire, Poison; Charmed, Poisoned". Conditions in it are passed over. */
export function readDamageTypes(line: string): DamageType[] {
  const found = new Set<DamageType>();
  for (const part of line.split(/[,;]/)) {
    const type = damageTypeFrom(part);
    if (type) found.add(type);
  }
  return DAMAGE_TYPES.filter((t) => found.has(t));
}

/** The rule book's fifteen conditions by key, in the book's order: what someone can have Immunity to. */
export const CONDITION_KEYS: readonly string[] = BOOK_CONDITIONS.map((c) => c.name.toLowerCase());

/** A condition's key as the book names it: "poisoned" is "Poisoned". */
export const conditionName = (key: string): string => BOOK_CONDITIONS.find((c) => c.name.toLowerCase() === key)?.name ?? key;

/**
 * The conditions named in a line such as "Poison; Exhaustion, Poisoned", by key. Damage types in it are passed over:
 * "Poison" is damage, "Poisoned" a condition. One the book names with a proviso ("Charmed (except from its vampire
 * master)") is no Immunity to keep: `partly` has it as printed.
 */
export function readConditions(line: string): { keys: string[]; partly: string[] } {
  const found = new Set<string>();
  const partly: string[] = [];
  for (const part of line.split(/[,;]/)) {
    const said = part.replace(/\*/g, "").trim();
    const m = /^([A-Za-z]+)(?:\s*\((.+)\))?$/.exec(said);
    const key = m?.[1]?.toLowerCase() ?? "";
    if (!CONDITION_KEYS.includes(key)) continue;
    if (m?.[2] !== undefined) partly.push(said);
    else found.add(key);
  }
  return { keys: CONDITION_KEYS.filter((k) => found.has(k)), partly };
}

// ---- vitals -----------------------------------------------------------------------

const whole = (v: unknown, low: number, high: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= low && v <= high;

/** What a fight needs to know about one person. Kept on their sheet, and used only in a world played the Full way. */
export interface Vitals {
  /** playing-the-game/damage-and-healing/hit-points: the Hit Points they have when uninjured. */
  hpMax: number;
  /** playing-the-game/d20-tests/attack-rolls/armor-class. */
  ac: number;
  /** Walking speed, in feet. As it is now (`vitalsNow`): what they go by, which is their wings' where those take them farther. */
  speed: number;
  /**
   * rules-glossary/rules-definitions/fly-speed: "A Fly Speed can be used to travel through the air." In feet, and
   * whether they can hover. A stat block prints it behind the walking Speed: "5 ft., Fly 40 ft. (hover)".
   */
  fly?: FlySpeed;
  /**
   * rules-glossary/rules-definitions/swim-speed: "A Swim Speed can be used to swim without expending the extra movement
   * normally associated with swimming." In feet. A stat block prints it behind the walking Speed: "10 ft., Swim 40 ft."
   */
  swim?: number;
  /** Walking Speeds that are for one of their forms: "40 ft. (wolf form only)", as { wolf: 40 } (src/shared/rulebook-forms.ts; docs/rulebook.md R274). */
  formSpeeds?: Record<string, number>;
  /** How far they see in the dark (rulebook-lit.ts, docs/rulebook.md R244): a stat block's, or one written by hand. What a species gives is beside it. */
  darkvision?: Darkvision;
  /** As it is now: what they have on their feet, where they go by another speed. Never kept on a sheet. */
  afoot?: number;
  /** As it is now: they are under water on the map of a fight (docs/rulebook.md R284). Never kept on a sheet. */
  sunk?: true;
  /** As it is now: what Resistance to Fire damage they have is the water's alone. Never kept on a sheet. */
  doused?: true;
  /** What they add to an Initiative roll: the Dexterity modifier unless a stat block prints another. */
  initiative: number;
  /** playing-the-game/damage-and-healing/resistance-and-vulnerability: damage of these types is halved. */
  resist: DamageType[];
  /** playing-the-game/damage-and-healing/immunity: damage of these types is not taken. */
  immune: DamageType[];
  /** Damage of these types is doubled. */
  vulnerable: DamageType[];
  /**
   * rules-glossary/rules-definitions/immunity: the conditions that do not affect them in any way, by key
   * ("poisoned"). A stat block prints them after its damage types: "Immunities Poison; Exhaustion, Poisoned".
   */
  proof?: string[];
  /**
   * At 0 Hit Points they fall Unconscious and make Death Saving Throws, as a
   * character does, where a monster would die
   * (playing-the-game/damage-and-healing/dropping-to-0-hit-points/instant-death:
   * a Game Master can "treat it like a character").
   */
  deathSaves: boolean;
  /**
   * rules-glossary/rules-definitions/hit-point-dice: the dice a creature can
   * spend during a Short Rest to regain Hit Points. A sheet without them
   * spends none.
   */
  hitDice?: HitDice;
}

/** So many feet on the wing, and whether they stay up with nothing to keep them there. */
export interface FlySpeed {
  feet: number;
  hover?: true;
  /** As it is now: a spell gave it to them (Fly), and it is no wings of theirs. Never kept on a sheet. */
  spell?: true;
}

/** So many Hit Point Dice of one size, as "5d8". */
export interface HitDice {
  count: number;
  die: number;
  /**
   * The dice of each size, the largest first, where there is more than one: "If your classes give you Hit Dice of
   * different types, track them separately." `count` is all of them together then, and `die` the largest.
   */
  kinds?: { count: number; die: number }[];
}

/** Dice put together by their size: "If these dice are the same die type, you can pool them together." */
export function pooledDice(dice: readonly { count: number; die: number }[]): HitDice | undefined {
  const kinds = HIT_DIE_SIZES.flatMap((die) => {
    const count = dice.reduce((n, d) => n + (d.die === die ? d.count : 0), 0);
    return count > 0 ? [{ count, die }] : [];
  }).reverse();
  if (kinds.length === 0) return undefined;
  return { count: kinds.reduce((n, k) => n + k.count, 0), die: kinds[0]!.die, ...(kinds.length > 1 ? { kinds } : {}) };
}
/** The dice of each size, one kind for somebody of one class. */
export const diceKinds = (h: HitDice): { count: number; die: number }[] => h.kinds ?? [{ count: h.count, die: h.die }];
/** "5d10 and 3d8". */
export const diceWords = (h: HitDice): string => diceKinds(h).map((k) => `${k.count}d${k.die}`).join(" and ");

/** The sizes the book's classes and stat blocks use. */
export const HIT_DIE_SIZES: readonly number[] = [4, 6, 8, 10, 12, 20];
export const HIT_DICE_MOST = 99;

/** Hit Point Dice from outside put in shape: nothing for none, or what is wrong with them. */
export function readHitDice(raw: unknown): { hitDice: HitDice | undefined } | { problem: string } {
  if (raw === undefined || raw === null) return { hitDice: undefined };
  const h = (typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (Array.isArray(h.kinds) && h.kinds.length > 1) {
    const read = h.kinds.map((k) => readHitDice(k && typeof k === "object" ? { count: (k as HitDice).count, die: (k as HitDice).die } : k));
    for (const k of read) if ("problem" in k) return k;
    const pool = pooledDice(read.flatMap((k) => ("hitDice" in k && k.hitDice ? [k.hitDice] : [])));
    return pool && pool.count > HIT_DICE_MOST ? { problem: `Hit Point Dice should be 1 to ${HIT_DICE_MOST} in all.` } : { hitDice: pool };
  }
  if (h.count === 0) return { hitDice: undefined };
  if (!whole(h.count, 1, HIT_DICE_MOST) || typeof h.die !== "number" || !HIT_DIE_SIZES.includes(h.die)) {
    return { problem: `Hit Point Dice should be 1 to ${HIT_DICE_MOST} dice of one size: d4, d6, d8, d10, d12 or d20.` };
  }
  return { hitDice: { count: h.count, die: h.die } };
}

/** A stat block's Hit Point Dice, from the dice printed beside its Hit Points: "135 (18d10 + 36)" has 18d10. */
export function hitDiceFromStatBlock(block: Pick<CreatureEntry, "hitPoints">): HitDice | undefined {
  const m = /^(\d+)d(\d+)\b/.exec((block.hitPoints?.dice ?? "").trim());
  if (!m) return undefined;
  const read = readHitDice({ count: Number(m[1]), die: Number(m[2]) });
  return "problem" in read ? undefined : read.hitDice;
}

export const HP_LOW = 1;
export const HP_HIGH = 999;
export const AC_LOW = 1;
export const AC_HIGH = 30;
export const SPEED_HIGH = 300;
export const INITIATIVE_LOW = -10;
export const INITIATIVE_HIGH = 30;

/** The Hit Points of someone with no sheet: the Commoner's, the book's ordinary person. */
export const COMMONER_HP = 4;
/** The Commoner's walking speed, and that of nearly every species. */
export const COMMONER_SPEED = 30;

/**
 * Someone whose sheet says nothing about a fight is the book's ordinary
 * person: the Commoner's Hit Points and speed, and the Armor Class and
 * Initiative their own Dexterity gives
 * (playing-the-game/d20-tests/attack-rolls/armor-class: "Base AC = 10 + the
 * creature's Dexterity modifier"; Initiative is a Dexterity check).
 */
export function plainVitals(sheet: Pick<Sheet, "scores">): Vitals {
  const dex = abilityModifier(sheet.scores.dex);
  return { hpMax: COMMONER_HP, ac: 10 + dex, speed: COMMONER_SPEED, initiative: dex, resist: [], immune: [], vulnerable: [], deathSaves: false };
}

/** What the sheet itself says of their vitals, or the ordinary person's when it says nothing: what the sheet's own page shows and saves. */
export function ownVitals(sheet: Sheet): Vitals {
  return sheet.vitals ?? plainVitals(sheet);
}

/**
 * A sheet's vitals as they are played. Armour that asks for more Strength
 * than they have "reduces the wearer's speed by 10 feet" (equipment/armor,
 * src/shared/rulebook-armor.ts).
 */
export function vitalsOf(sheet: Sheet): Vitals {
  const vitals = ownVitals(sheet);
  const slower = hindersOf(sheet).slower;
  // rules-glossary/rules-definitions/speed: what takes from a Speed takes as much from every special one.
  return slower > 0 ? { ...vitals, speed: Math.max(0, vitals.speed - slower), ...(vitals.fly ? { fly: { ...vitals.fly, feet: Math.max(0, vitals.fly.feet - slower) } } : {}), ...(vitals.swim ? { swim: Math.max(0, vitals.swim - slower) } : {}) } : vitals;
}

/**
 * Checks vitals that came from outside and puts them in shape, or says in
 * plain words what is wrong with them.
 */
export function readVitals(raw: unknown): { vitals: Vitals } | { problem: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!whole(r.hpMax, HP_LOW, HP_HIGH)) return { problem: `Hit Points should be a whole number from ${HP_LOW} to ${HP_HIGH}.` };
  if (!whole(r.ac, AC_LOW, AC_HIGH)) return { problem: `Armor Class should be a whole number from ${AC_LOW} to ${AC_HIGH}.` };
  if (!whole(r.speed, 0, SPEED_HIGH)) return { problem: `Speed should be a whole number of feet from 0 to ${SPEED_HIGH}.` };
  if (!whole(r.initiative, INITIATIVE_LOW, INITIATIVE_HIGH)) {
    return { problem: `The Initiative bonus should be a whole number from ${INITIATIVE_LOW} to ${INITIATIVE_HIGH}.` };
  }
  const wings = (r.fly && typeof r.fly === "object" ? r.fly : null) as Record<string, unknown> | null;
  const night = (r.darkvision && typeof r.darkvision === "object" ? r.darkvision : null) as Record<string, unknown> | null;
  if (night && !whole(night.feet, 0, DARKVISION_HIGH)) return { problem: `Darkvision should be a whole number of feet from 0 to ${DARKVISION_HIGH}.` };
  if (wings && !whole(wings.feet, 0, SPEED_HIGH)) return { problem: `Fly Speed should be a whole number of feet from 0 to ${SPEED_HIGH}.` };
  if (r.swim !== undefined && r.swim !== null && !whole(r.swim, 0, SPEED_HIGH)) return { problem: `Swim Speed should be a whole number of feet from 0 to ${SPEED_HIGH}.` };
  const gaits = Object.entries((r.formSpeeds && typeof r.formSpeeds === "object" ? r.formSpeeds : {}) as Record<string, unknown>).filter((x): x is [string, number] => /^[a-z]{1,20}$/.test(x[0]) && whole(x[1], 0, SPEED_HIGH)).slice(0, 4);
  const dice = readHitDice(r.hitDice);
  if ("problem" in dice) return dice;
  const types = (v: unknown): DamageType[] => {
    const named = new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string"));
    return DAMAGE_TYPES.filter((t) => named.has(t));
  };
  const proofed = new Set((Array.isArray(r.proof) ? r.proof : []).filter((x): x is string => typeof x === "string"));
  const proof = CONDITION_KEYS.filter((k) => proofed.has(k));
  return {
    vitals: {
      hpMax: r.hpMax,
      ac: r.ac,
      speed: r.speed,
      ...(wings && (wings.feet as number) > 0 ? { fly: { feet: wings.feet as number, ...(wings.hover === true ? { hover: true as const } : {}) } } : {}),
      ...(typeof r.swim === "number" && r.swim > 0 ? { swim: r.swim } : {}),
      ...(gaits.length > 0 ? { formSpeeds: Object.fromEntries(gaits) } : {}),
      ...(night && (night.feet as number) > 0 ? { darkvision: { feet: night.feet as number, ...(night.magic === true ? { magic: true as const } : {}) } } : {}),
      initiative: r.initiative,
      resist: types(r.resist),
      immune: types(r.immune),
      vulnerable: types(r.vulnerable),
      deathSaves: r.deathSaves === true,
      ...(dice.hitDice ? { hitDice: dice.hitDice } : {}),
      ...(proof.length > 0 ? { proof } : {}),
    },
  };
}

/** Vitals in a sentence or two, for a list of sheets. */
export function vitalsWords(v: Vitals): string {
  return [
    `Hit Points ${v.hpMax}, Armor Class ${v.ac}, speed ${v.speed} feet${Object.entries(v.formSpeeds ?? {}).map(([form, feet]) => ` (${feet} as a ${form})`).join("")}${v.fly ? `, ${flyWords(v.fly)}` : ""}${v.swim ? `, ${swimWords(v.swim)}` : ""}, Initiative ${signed(v.initiative)}.`,
    v.resist.length > 0 ? `Resists ${v.resist.join(", ")}.` : "",
    v.immune.length > 0 ? `Immune to ${v.immune.join(", ")}.` : "",
    v.vulnerable.length > 0 ? `Vulnerable to ${v.vulnerable.join(", ")}.` : "",
    v.proof && v.proof.length > 0 ? `${proofWords(v.proof)}.` : "",
    v.darkvision ? `${darkvisionWords(v.darkvision)}.` : "",
    v.deathSaves ? "Makes Death Saving Throws." : "",
    v.hitDice ? `Hit Point Dice: ${diceWords(v.hitDice)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** "40 ft. (wolf form only)", of a stat block's Speed: the walking Speeds that are for one form. */
export function readFormSpeeds(speed: string): Record<string, number> | undefined {
  const all = [...speed.matchAll(/(?:^|, )(\d+) ft\. \((\w+) form only\)/g)].map((m): [string, number] => [m[2]!, Number(m[1])]);
  return all.length > 0 ? Object.fromEntries(all) : undefined;
}

/** "Fly Speed 40 feet (hover)", for a sheet's own lines. */
export const flyWords = (fly: FlySpeed): string => `Fly Speed ${fly.feet} feet${fly.hover ? " (hover)" : ""}`;

/** "Swim Speed 40 feet", for a sheet's own lines. */
export const swimWords = (feet: number): string => `Swim Speed ${feet} feet`;

/** The Swim Speed a stat block prints: "10 ft., Swim 40 ft." */
export function readSwim(speed: string): number | undefined {
  const m = /(?:^|, )Swim (\d+) ft\./.exec(speed);
  return m ? within(Number(m[1]), 0, SPEED_HIGH) : undefined;
}

/** "Conditions that never take hold: Exhaustion, Poisoned", for a sheet's own lines. */
export const proofWords = (keys: readonly string[]): string => `Conditions that never take hold: ${keys.map(conditionName).join(", ")}`;

// ---- from a stat block -------------------------------------------------------------

export type StatBlockVitals = Pick<CreatureEntry, "name" | "abilities" | "fields" | "armorClass" | "hitPoints" | "initiative">;

const within = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, Math.round(n)));

/**
 * The Fly Speed a stat block prints: "10 ft., Fly 40 ft.", "5 ft., Fly 40 ft. (hover)". One that depends on something
 * else ("Fly 40 ft. (Wasp only)", "Climb or Fly 20 ft.") is none, and is answered as `partly`.
 */
export function readFly(speed: string): { fly?: FlySpeed; partly?: string } {
  const m = /(^|, |\bor )Fly (\d+) ft\.(?: \(([^)]*)\))?/.exec(speed);
  if (!m) return {};
  const said = (m[3] ?? "").trim();
  if (m[1] === "or " || (said !== "" && said !== "hover")) return { partly: /(?:\w+ or )?Fly[^,]*/.exec(speed)![0].trim() };
  return { fly: { feet: within(Number(m[2]), 0, SPEED_HIGH), ...(said === "hover" ? { hover: true as const } : {}) } };
}

/**
 * The vitals a stat block prints. A handful of creatures that a spell calls
 * up have numbers that depend on the spell or on whoever cast it; for those
 * the sheet starts at the lowest the book's line allows and a note says so.
 * Of the speeds the walking one, the Fly Speed and the Swim Speed are kept:
 * climbing and burrowing stay in the book.
 */
export function vitalsFromStatBlock(block: StatBlockVitals): { vitals: Vitals; notes: string[] } {
  const notes: string[] = [];
  const dex = abilityModifier(block.abilities.dex.score);

  const printedAc = (block.fields.AC ?? "").trim();
  const ac = within(block.armorClass ?? 10 + dex, AC_LOW, AC_HIGH);
  if (!/^\d+$/.test(printedAc)) {
    notes.push(`The rule book gives ${block.name} an Armor Class that depends on something else (“${printedAc}”). This sheet starts it at ${ac}.`);
  }

  const printedHp = (block.fields.HP ?? "").trim();
  const plainHp = /^\d+ \(\d+d\d+(?: [+\u2212\u2013-] \d+)?\)$/.test(printedHp);
  const firstHp = /\d+/.exec(printedHp)?.[0];
  const hpMax = within(block.hitPoints?.average ?? (firstHp ? Number(firstHp) : HP_LOW), HP_LOW, HP_HIGH);
  if (!plainHp) {
    notes.push(`The rule book gives ${block.name} Hit Points that depend on something else (“${printedHp}”). This sheet starts them at ${hpMax}.`);
  }

  const initiative = within(block.initiative?.bonus ?? dex, INITIATIVE_LOW, INITIATIVE_HIGH);
  if (!block.initiative) {
    notes.push(`The rule book prints no Initiative for ${block.name}. This sheet gives it its Dexterity modifier, ${signed(dex)}.`);
  }

  const walking = /^\s*(\d+)\s*ft/.exec(block.fields.Speed ?? "")?.[1];
  const speed = within(walking ? Number(walking) : COMMONER_SPEED, 0, SPEED_HIGH);
  const flies = readFly(block.fields.Speed ?? "");
  if (flies.partly) {
    notes.push(`The rule book gives ${block.name} a Fly Speed that depends on something else (“${flies.partly}”). This sheet leaves it out: write it under “Fly Speed” when it holds.`);
  }
  const gaits = readFormSpeeds(block.fields.Speed ?? "");
  const swim = readSwim(block.fields.Speed ?? "");
  const night = readDarkvision(block.fields.Senses ?? "");
  const hitDice = hitDiceFromStatBlock(block);
  // "Immunities Poison; Exhaustion, Poisoned": the damage types, and the conditions that never take hold of it.
  const conditions = readConditions(block.fields.Immunities ?? "");
  for (const said of conditions.partly) {
    notes.push(`The rule book gives ${block.name} an Immunity that depends on something else (“${said}”). This sheet leaves it out: tick it under “Conditions that never take hold” when it holds.`);
  }

  return {
    vitals: {
      hpMax,
      ac,
      speed,
      ...(flies.fly ? { fly: flies.fly } : {}),
      ...(swim ? { swim } : {}),
      ...(gaits ? { formSpeeds: gaits } : {}),
      ...(night ? { darkvision: night } : {}),
      initiative,
      resist: readDamageTypes(block.fields.Resistances ?? ""),
      immune: readDamageTypes(block.fields.Immunities ?? ""),
      vulnerable: readDamageTypes(block.fields.Vulnerabilities ?? ""),
      deathSaves: false,
      ...(hitDice ? { hitDice } : {}),
      ...(conditions.keys.length > 0 ? { proof: conditions.keys } : {}),
    },
    notes,
  };
}

// ---- from a class ------------------------------------------------------------------

/** A class's Hit Point Die, read from its "D10 per Fighter level". */
export function hitDieOf(cls: Pick<ClassEntry, "coreTraits">): number {
  const m = /\bD(\d+)\b/i.exec(cls.coreTraits["Hit Point Die"] ?? "");
  return m ? Number(m[1]) : 8;
}

/**
 * The Hit Point maximum of a character of one class at a level, taking the
 * fixed number at each level after the first
 * (character-creation/create-your-character/step-5-character-creation-details/fill-in-numbers,
 * "Level 1 Hit Points by Class": the die's highest face plus the Constitution
 * modifier; character-creation/level-advancement/gaining-a-level, "Fixed Hit
 * Points by Class": half the die plus one, plus the Constitution modifier,
 * for each level gained).
 */
export function hitPointsAt(hitDie: number, level: number, constitution: number): number {
  const con = abilityModifier(constitution);
  const first = hitDie + con;
  const later = (hitDie / 2 + 1 + con) * (Math.max(1, level) - 1);
  return Math.max(HP_LOW, first + later);
}

/** The walking speed a species gives, read from its "30 feet". */
export function speedOf(species: Pick<SpeciesEntry, "speed"> | null | undefined): number {
  const m = /(\d+)/.exec(species?.speed ?? "");
  return m ? Number(m[1]) : COMMONER_SPEED;
}

/**
 * The two classes whose first level gives another way to work out Armor
 * Class while they wear no armour (classes/barbarian/barbarian-class-features/level-1-unarmored-defense,
 * classes/monk/monk-class-features/level-1-unarmored-defense).
 */
export const UNARMORED_DEFENSE: Readonly<Record<string, { with: "con" | "wis"; section: string; shield: boolean }>> = {
  barbarian: { with: "con", section: "classes/barbarian/barbarian-class-features/level-1-unarmored-defense", shield: true },
  monk: { with: "wis", section: "classes/monk/monk-class-features/level-1-unarmored-defense", shield: false },
};

// ---- armour ------------------------------------------------------------------------

/** What a line of the armour table gives: a base, whether Dexterity is added, and the most of it that counts. */
export function readArmorClass(text: string): { base: number; dex: boolean; dexMax: number | null; shield: boolean } | undefined {
  const t = text.trim();
  const bonus = /^\+(\d+)$/.exec(t);
  if (bonus) return { base: Number(bonus[1]), dex: false, dexMax: null, shield: true };
  const m = /^(\d+)(?:\s*\+\s*Dex modifier(?:\s*\(max (\d+)\))?)?$/i.exec(t);
  if (!m) return undefined;
  return { base: Number(m[1]), dex: /Dex/i.test(t), dexMax: m[2] === undefined ? null : Number(m[2]), shield: false };
}

/**
 * Armor Class from what is worn (equipment/armor): the armour's own number,
 * with the Dexterity modifier where its line says so and no more of it than
 * the line allows; 10 plus the Dexterity modifier with no armour; and a
 * Shield's bonus on top.
 */
export function armorClassWith(armor: Pick<ArmorEntry, "armorClass"> | null, shield: Pick<ArmorEntry, "armorClass"> | null, dexterity: number): number {
  const dex = abilityModifier(dexterity);
  const worn = armor ? readArmorClass(armor.armorClass) : undefined;
  const body = worn && !worn.shield ? worn.base + (worn.dex ? (worn.dexMax === null ? dex : Math.min(dex, worn.dexMax)) : 0) : 10 + dex;
  const held = shield ? readArmorClass(shield.armorClass) : undefined;
  return within(body + (held?.shield ? held.base : 0), AC_LOW, AC_HIGH);
}

// ---- damage ------------------------------------------------------------------------

/**
 * What an amount of damage comes to against someone
 * (playing-the-game/damage-and-healing): none of a type they are immune to;
 * otherwise Resistance halves it, rounded down, and then Vulnerability
 * doubles it, in that order (resistance-and-vulnerability/order-of-application).
 */
export function damageAgainst(
  v: Pick<Vitals, "resist" | "immune" | "vulnerable">,
  amount: number,
  type: DamageType | "",
): { taken: number; because: string[] } {
  const dealt = Math.max(0, Math.floor(amount));
  if (type === "") return { taken: dealt, because: [] };
  if (v.immune.includes(type)) return { taken: 0, because: [`Immune to ${type} damage: none of it is taken.`] };
  const because: string[] = [];
  let taken = dealt;
  if (v.resist.includes(type)) {
    taken = Math.floor(taken / 2);
    because.push(`Resists ${type} damage: halved.`);
  }
  if (v.vulnerable.includes(type)) {
    taken *= 2;
    because.push(`Vulnerable to ${type} damage: doubled.`);
  }
  return { taken, because };
}

// ---- what happens to Hit Points, as the story's events ------------------------------

/**
 * What reaching 0 Hit Points means for someone
 * (playing-the-game/damage-and-healing/dropping-to-0-hit-points):
 *
 * - "dies": a monster "dies the instant it drops to 0 Hit Points".
 * - "saves": a character falls Unconscious and makes Death Saving Throws.
 * - "spared": the same as "saves", except that where the book says they die,
 *   they are left Stable at 0 instead. This is not the book's: it is how the
 *   player's own character is kept from being killed by a die unless the
 *   world says otherwise.
 */
export type Fate = "dies" | "saves" | "spared";

/** One thing that happened to someone's Hit Points. Kept in the story as the data of a dice event. */
export type BookEvent =
  | {
      type: "damage";
      personId: number;
      who: string;
      /** As dealt. */
      amount: number;
      kind: DamageType | "";
      /** As taken, after Immunity, Resistance and Vulnerability. */
      taken: number;
      /** Hit Points they lose to a wound, which is no damage: nothing resists it, and Temporary Hit Points don't take it (docs/rulebook.md R262). */
      bled?: true;
      /** From a Critical Hit: at 0 Hit Points it costs two Death Saving Throw failures. */
      crit: boolean;
      /** The attacker chose to knock them out rather than bring them to 0 (rules-glossary/rules-definitions/knocking-out-a-creature). */
      knockOut: boolean;
      /**
       * What the hit says of whoever it reduces to 0 Hit Points: "dies" (a Mummy's: "A creature dies and turns to dust
       * if reduced to 0 Hit Points by this attack") or "stable" (a Phase Spider's: "the target becomes Stable").
       */
      at0?: "dies" | "stable";
      /** How their body goes if they die of it, where nothing is left of it (rulebook-remains.ts). */
      gone?: Gone;
      /** What the hit takes from them besides leaves nothing to live by, and they die of it: a Shadow's "The target dies if this reduces that score to 0." */
      spent?: true;
      /** Their Hit Point maximum when it happened. */
      max: number;
      fate: Fate;
      because: string[];
      /**
       * They are an Orc whose Relentless Endurance is unspent: "When you are
       * reduced to 0 Hit Points but not killed outright, you can drop to 1 Hit
       * Point instead" (character-origins/character-species/species-descriptions/orc).
       * Left out for anyone else. Whether this blow is the one it answers is `endures`.
       */
      endure?: true;
      /**
       * Their name is on the page a Warlock's Gift of the Protectors puts in a Book of Shadows, and its magic is unspent:
       * "When any creature whose name is on the page is reduced to 0 Hit Points but not killed outright, the creature
       * magically drops to 1 Hit Point instead" (classes/warlock/eldritch-invocation-options/gift-of-the-protectors).
       * `by` is the Warlock, whose magic the blow spends. Whether this blow is the one it answers is `endures`.
       */
      page?: { by: number; who: string };
      /**
       * Death Ward is on them: "The first time the target would drop to 0 Hit Points before the spell ends, the target
       * instead drops to 1 Hit Point, and the spell ends" (spells/spell-descriptions/death-ward). However hard the blow.
       */
      ward?: true;
      /** What a Resistance held on them took off it, already out of `taken`: 1d4, once a turn (src/shared/rulebook-held.ts). */
      eased?: number;
      /** Half of it, rounded up, went to what guards them, and is out of `taken` already: a Shield Guardian (docs/rulebook.md R253). */
      bound?: { to: number; amount: number };
      /** What dealt it, where the app did so by itself and no attack or spell stands in the same line: a spell's name. */
      from?: string;
      /**
       * A Trait of theirs asked for a saving throw as it would have brought them to 0 Hit Points: a Zombie's Undead
       * Fortitude, "On a successful save, the zombie drops to 1 Hit Point instead" (docs/rulebook.md R239). `says`: the roll.
       */
      firm?: { name: string; ok: boolean; says: string };
      /** A curse in them answers 0 Hit Points: "it instead becomes a Werewolf under the GM's control and has 10 Hit Points" (docs/rulebook.md R260). `source`: what cursed them. */
      turns?: { into: string; hp: number; max: number; source: string };
      /** A Trait gives them as many Hit Points as they were dealt damage of this kind: a Flesh Golem's Lightning Absorption. */
      drinks?: { name: string; kind: string; amount: number };
      /** 0 Hit Points alone do not kill them: a Troll's Regeneration has them up again as their turn comes, or else they die then. `stops`: the damage that keeps it from them. */
      lasts?: { name: string; stops: string[] };
      /** It was damage that one of their Traits goes by: a Troll's Regeneration does nothing on its next turn, and a Flesh Golem shrinks from Fire. */
      burnt?: true;
      /** How much of it was of the kind that cuts a limb off them, after every defence of theirs: a Troll's Loathsome Limbs (docs/rulebook.md R250). */
      cut?: number;
    }
  /**
   * With `raised`, it is no healing: a spell raised their Hit Point maximum by that much and their Hit Points with
   * it (Aid), and `max` is the maximum as it raised it. The line says so in place of "is healed". With `barred`,
   * the name of what kept them from regaining any, and `amount` is 0 (docs/rulebook.md R219).
   */
  | { type: "heal"; personId: number; who: string; amount: number; max: number; raised?: number; barred?: string }
  | { type: "temp"; personId: number; who: string; amount: number }
  | { type: "set"; personId: number; who: string; hp: number; max: number }
  | {
      type: "death-save";
      personId: number;
      who: string;
      /** The d20 as it fell. */
      rolled: number;
      fate: Fate;
      /** What keeps them from regaining Hit Points, by name: a 20 is then a success like any other. */
      barred?: string;
      /** Luck: the die first came up 1 and was rolled again. */
      lucky?: boolean;
      /** What Exhaustion takes off the roll. Left out when it takes nothing. */
      off?: number;
      /** What a Paladin's Aura of Protection they stand in adds to the roll, and whose it is (rulebook-aura.ts). Left out when they stand in none. */
      plus?: { amount: number; by: string };
      /**
       * A Champion's Defy Death: both dice of the Advantage as they fell. `rolled` is then the one that counts, and
       * is 20 when the higher was 18 or 19 ("when you roll 18-20 on a Death Saving Throw, you gain the benefit of
       * rolling a 20 on it").
       */
      dice?: number[];
      /** The spell the Advantage came from, where it was no Defy Death (Beacon of Hope). */
      better?: string;
      /** What a Warding Bond adds: "a +1 bonus to AC and saving throws". */
      bond?: number;
    }
  /**
   * First aid worked. With `rested`, it was the end of a Short Rest that
   * brought someone knocked out round: the same thing happens to them, only
   * the line differs. It is not a kind of its own, because a version of
   * Cerberus from before it could then not open the story. With `by`, a
   * spell did what first aid does, and the line names it (Spare the Dying).
   */
  | { type: "aid"; personId: number; who: string; rested?: true; by?: string }
  /** `fate`: in a world that spares them, what kills outright leaves them down and not dying (Power Word Kill). */
  | { type: "dead"; personId: number; who: string; fate?: "spared" }
  | { type: "revive"; personId: number; who: string; hp: number; max: number }
  /** A Long Rest finished: all lost Hit Points back, Temporary Hit Points gone. */
  /** With `barred`, the name of what kept them from regaining any Hit Points, as with a healing (docs/rulebook.md R260). */
  | { type: "rest"; personId: number; who: string; max: number; barred?: string };

/**
 * How someone stands:
 *
 * - "up": on their feet, with Hit Points.
 * - "out": knocked out, at 1 Hit Point and Unconscious.
 * - "dying": at 0 Hit Points, Unconscious, making Death Saving Throws.
 * - "stable": at 0 Hit Points, Unconscious, no longer making them.
 * - "dead".
 */
export type StandingState = "up" | "out" | "dying" | "stable" | "dead";

export interface Standing {
  hp: number;
  /** playing-the-game/damage-and-healing/temporary-hit-points. */
  temp: number;
  state: StandingState;
  /** Death Saving Throws so far: three of either settles it. */
  successes: number;
  failures: number;
  /** The dice would have killed them, and the world kept them alive. */
  spared: boolean;
  /** What the blow just now turned them into in place of bringing them down, by its name (docs/rulebook.md R260). */
  turned?: string;
}

export function freshStanding(max: number): Standing {
  return { hp: max, temp: 0, state: "up", successes: 0, failures: 0, spared: false };
}

const down = (s: Standing, over: Partial<Standing>): Standing => ({ ...s, hp: 0, successes: 0, failures: 0, ...over });

/** Where the book says "you die": dead, or left Stable for someone the dice may not kill. */
function wouldDie(s: Standing, fate: Fate): Standing {
  return fate === "spared" ? down(s, { state: "stable", spared: true }) : down(s, { state: "dead", temp: 0 });
}

/**
 * Whether a blow is the one an Orc's Relentless Endurance answers: it would
 * bring them from above 0 Hit Points to 0, and it does not kill them outright.
 * Outright is Massive Damage, "the character dies if the remainder equals or
 * exceeds their Hit Point maximum". A blow that knocks out leaves 1 Hit Point
 * already, so they were never reduced to 0. The book says "you can": the app
 * always does, the first time since a Long Rest, as it rolls a Halfling's 1 again.
 * A name on a Warlock's page is answered by the same blow, in the same words
 * of the book, and with no choice in it: "the creature magically drops to 1
 * Hit Point instead".
 */
export function endures(s: Standing, e: BookEvent): boolean {
  if (e.type !== "damage" || (e.endure !== true && e.page === undefined && e.ward !== true) || e.knockOut || s.state === "dead" || s.hp <= 0) return false;
  const left = e.bled ? e.taken : e.taken - Math.min(s.temp, e.taken);
  // A Death Ward asks nothing about being killed outright: they would drop to 0, and drop to 1 instead.
  if (e.ward) return left >= s.hp;
  // "The target dies if it is reduced to 0 Hit Points by this attack": that is killed outright.
  if (e.at0 === "dies") return false;
  return left >= s.hp && left - s.hp < e.max;
}

/**
 * What a blow that leaves them at 1 Hit Point spends: the magic of the page
 * their name is on, which is no choice of theirs, and otherwise their own
 * Relentless Endurance, which is kept for another day when the page answered.
 * A Death Ward comes before both: it answers the first such blow whatever else would.
 */
export function enduredBy(s: Standing, e: BookEvent): "ward" | "page" | "own" | null {
  // spells/spell-descriptions/death-ward: "an effect that would kill it instantly without dealing damage" is negated, and the spell ends.
  if (e.type === "damage" && e.spent && e.ward && s.state !== "dead") return "ward";
  if (e.type !== "damage" || !endures(s, e)) return null;
  if (e.ward) return "ward";
  return e.page ? "page" : "own";
}

/** What has answered inside one line so far: the Warlocks whose page did, and the people whose own Relentless Endurance did. */
export interface Endured {
  pages: Set<number>;
  own: Set<number>;
  wards: Set<number>;
}
export const noneEndured = (): Endured => ({ pages: new Set(), own: new Set(), wards: new Set() });

/**
 * One blow of a line that can hold several. Each answers once, and the line
 * is not in the story yet for the next blow to read that from: a page, "Once
 * this magic is triggered, no creature can benefit from it until you finish a
 * Long Rest", for everyone whose name is on it; Relentless Endurance, "Once
 * you use this trait, you can't do so again until you finish a Long Rest",
 * for the one who has it. The blow comes back without what is spent already.
 */
export function onceEndured(seen: Endured, before: Standing, made: BookEvent): BookEvent {
  if (made.type !== "damage") return made;
  let e = made;
  if (e.page && seen.pages.has(e.page.by)) {
    const { page: _spent, ...plain } = e;
    e = plain;
  }
  if (e.endure && seen.own.has(e.personId)) {
    const { endure: _spent, ...plain } = e;
    e = plain;
  }
  if (e.ward && seen.wards.has(e.personId)) {
    const { ward: _spent, ...plain } = e;
    e = plain;
  }
  const by = enduredBy(before, e);
  if (by === "ward") seen.wards.add(e.personId);
  else if (by === "page") seen.pages.add(e.page!.by);
  else if (by === "own") seen.own.add(e.personId);
  return e;
}

/** Whose Book of Shadows it is, as the line of a blow says it: their own, or a Warlock's by name. */
const pageWords = (e: { personId: number; page?: { by: number; who: string } }): string => (e.page?.by === e.personId ? "their own Book of Shadows" : `${e.page?.who}'s Book of Shadows`);

/** A Death Saving Throw's total: the die, less what Exhaustion takes off a D20 Test, and with what a Paladin's aura adds to a saving throw. */
export function deathSaveTotal(e: { rolled: number; off?: number; plus?: { amount: number }; bond?: number }): number {
  return e.rolled - (e.off ?? 0) + (e.plus?.amount ?? 0) + (e.bond ?? 0);
}

/** Whether it succeeded: "If the roll is 10 or higher, you succeed." A 1 on the die never does, whatever is added: "you suffer two failures". */
const deathSaved = (e: { rolled: number; off?: number; plus?: { amount: number }; bond?: number }): boolean => e.rolled !== 1 && deathSaveTotal(e) >= 10;

/** What damage does to them: the one event with more than a line to it. */
function harmed(s: Standing, e: Extract<BookEvent, { type: "damage" }>): Standing {
  // The line's maximum is theirs as it stood then. Where a spell had raised it and has ended since, they kept no
  // more Hit Points than that (Aid: the increase is "for the duration"), and the damage comes off what was left.
  if (e.max >= 1 && s.hp > e.max) s = { ...s, hp: e.max };
  // "If you have Temporary Hit Points and take damage, those points are lost first."
  const fromTemp = e.bled ? 0 : Math.min(s.temp, e.taken);
  const left = e.taken - fromTemp;
  const temp = s.temp - fromTemp;
  // A Shadow's Draining Swipe: "The target dies if this reduces that score to 0", however many Hit Points they have.
  if (e.spent && !e.ward) return wouldDie({ ...s, temp }, e.fate === "dies" ? "saves" : e.fate);
  if (left <= 0) return { ...s, temp };
  if (s.hp > 0) {
    if (left < s.hp) return { ...s, temp, hp: s.hp - left };
    // "You can instead reduce the creature to 1 Hit Point. The creature then has the Unconscious condition."
    // Someone knocked out already has that 1 Hit Point, and the choice is there for the next blow too.
    if (e.knockOut) return { ...s, temp, hp: 1, state: "out" };
    // Relentless Endurance: "you can drop to 1 Hit Point instead."
    if (endures(s, e)) return { ...s, temp, hp: 1 };
    // Undead Fortitude: "On a successful save, the zombie drops to 1 Hit Point instead."
    if (e.firm?.ok) return { ...s, temp, hp: 1 };
    // "If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf": however hard the blow, it never drops.
    if (e.turns) return { ...s, temp, hp: e.turns.hp, turned: e.turns.into };
    // "The troll dies only if it starts its turn with 0 Hit Points and doesn't regenerate." Until then it lies there.
    if (e.lasts) return down({ ...s, temp }, { state: "stable", spared: false });
    // A hit that says how it ends (docs/rulebook.md R219): "The target dies if it is reduced to 0 Hit Points by this
    // attack", or "the target becomes Stable", which is so of a monster as of anybody.
    if (e.at0 === "dies") return wouldDie({ ...s, temp }, e.fate === "dies" ? "saves" : e.fate);
    if (e.at0 === "stable" && left - s.hp < e.max) return down({ ...s, temp }, { state: "stable", spared: false });
    if (e.fate === "dies") return down({ ...s, temp }, { state: "dead", temp: 0 });
    // Massive Damage: "the character dies if the remainder equals or exceeds their Hit Point maximum".
    if (left - s.hp >= e.max) return wouldDie({ ...s, temp }, e.fate);
    return down({ ...s, temp }, { state: "dying", spared: false });
  }
  // Damage at 0 Hit Points.
  if (e.lasts) return { ...s, temp };
  if (e.fate === "dies" || left >= e.max) return wouldDie({ ...s, temp }, e.fate === "dies" ? "saves" : e.fate);
  // "If the creature takes damage, it stops being Stable and starts making Death Saving Throws again."
  const failures = (s.state === "stable" ? 0 : s.failures) + (e.crit ? 2 : 1);
  if (failures >= 3) return wouldDie({ ...s, temp }, e.fate);
  return { ...s, temp, state: "dying", successes: s.state === "stable" ? 0 : s.successes, failures, spared: false };
}

/**
 * How someone stands after one more thing has happened to them. Every branch
 * is a sentence of playing-the-game/damage-and-healing.
 */
export function applyEvent(s: Standing, e: BookEvent): Standing {
  // Said once, of the blow that did it: what became of them since is read from the lines (rulebook-lasting.ts).
  if (s.turned) {
    const { turned: _turned, ...rest } = s;
    s = rest;
  }
  if (e.type === "revive") return { hp: Math.min(e.max, Math.max(1, e.hp)), temp: 0, state: "up", successes: 0, failures: 0, spared: false };
  // "A dead creature has no Hit Points and can't regain them unless it is first revived."
  if (s.state === "dead") return s;
  switch (e.type) {
    case "damage": {
      const after = harmed(s, e);
      // What they drink in comes on top of what the rest of the blow took, where that left them standing.
      return e.drinks && e.drinks.amount > 0 && after.hp > 0 ? { ...after, state: "up", hp: Math.max(after.hp, Math.min(e.max, after.hp + e.drinks.amount)) } : after;
    }
    case "heal": {
      if (e.amount <= 0) return s;
      // "Your Hit Points can't exceed your Hit Point maximum." Regaining any ends being Unconscious at 0.
      return { ...s, hp: Math.min(e.max, s.hp + e.amount), state: "up", successes: 0, failures: 0, spared: false };
    }
    case "temp":
      // "Temporary Hit Points can't be added together ... you decide whether to keep the ones you have
      // or to gain the new ones": giving them is the choice to take the new ones.
      return { ...s, temp: Math.max(0, e.amount) };
    case "set": {
      const hp = Math.min(e.max, Math.max(1, e.hp));
      return { ...s, hp, state: "up", successes: 0, failures: 0, spared: false };
    }
    case "death-save": {
      if (s.state !== "dying") return s;
      // "If you roll a 20 on the d20, you regain 1 Hit Point."
      if (e.rolled === 20 && !e.barred) return { ...s, hp: 1, state: "up", successes: 0, failures: 0 };
      // "If the roll is 10 or higher, you succeed", and a D20 Test's roll "is reduced by 2 times your Exhaustion
      // level". It is a saving throw ("Unlike other saving throws, this one isn't tied to an ability score"), so an
      // Aura of Protection they stand in adds to it. The 1 and the 20 are what the die itself shows. A 1 is two failures.
      const saved = deathSaved(e);
      const successes = s.successes + (saved ? 1 : 0);
      const failures = s.failures + (e.rolled === 1 ? 2 : saved ? 0 : 1);
      if (failures >= 3) return wouldDie(s, e.fate);
      if (successes >= 3) return down(s, { state: "stable" });
      return { ...s, successes, failures };
    }
    case "aid":
      // First aid: a dying creature becomes Stable; one knocked out comes round, as they do at the end of a Short Rest
      // (playing-the-game/damage-and-healing/healing, "Knocking Out a Creature": "It then starts a Short Rest, at the
      // end of which that condition ends on it"). They keep the 1 Hit Point they were left with.
      if (s.state === "dying") return down(s, { state: "stable" });
      if (s.state === "out") return { ...s, state: "up" };
      return s;
    case "dead":
      if (e.fate === "spared") return wouldDie(s, "spared");
      return down(s, { state: "dead", temp: 0, spared: false });
    case "rest":
      // rules-glossary/rules-definitions/long-rest: "To start a Long Rest, you must have at least 1 Hit
      // Point", and at its end "You regain all lost Hit Points". Temporary Hit Points "last until
      // they're depleted or you finish a Long Rest".
      if (s.hp < 1) return s;
      return { ...s, hp: e.barred ? Math.min(s.hp, e.max) : e.max, temp: 0, state: "up", successes: 0, failures: 0, spared: false };
  }
}

/**
 * How someone stands now: everything that happened to them in the story, in order, from uninjured. `raised` is how
 * much of `max` something that lasts on them gave (Aid): they began the story without it, and the line that gave it
 * carries the Hit Points that came with it.
 */
export function standingOf(events: readonly BookEvent[], personId: number, max: number, raised = 0, /** What they had uninjured as the story began, where that is another number: whoever has become something else since. */ began = max - raised): Standing {
  let s = freshStanding(began);
  let touched = false;
  for (const e of events) {
    if (e.personId !== personId) continue;
    s = applyEvent(s, e);
    touched = true;
  }
  // A sheet changed since: nobody has more Hit Points than their maximum.
  if (!touched) return s;
  return s.hp > max ? { ...s, hp: max } : s;
}

/** "A creature is Bloodied while it has half its Hit Points or fewer remaining." */
export function bloodied(s: Standing, max: number): boolean {
  return s.state === "up" && s.hp * 2 <= max;
}

/** How someone stands in a few words, without a number: what the narrator is told and what a list shows. */
export function standingWords(s: Standing, max: number): string {
  if (s.state === "dead") return "dead";
  if (s.state === "dying") return "down: unconscious and dying";
  if (s.state === "stable") return "down: unconscious, no longer dying";
  if (s.state === "out") return "knocked out";
  if (s.hp >= max) return "unhurt";
  return bloodied(s, max) ? "Bloodied: badly hurt" : "hurt";
}

/** Whether they can act: on their feet and conscious. */
export function canAct(s: Standing): boolean {
  return s.state === "up";
}

// ---- what the play screen is sent, and the line an event leaves in the story --------

/** How one person in the scene stands, for the play screen. */
export interface StandingView {
  personId: number;
  name: string;
  max: number;
  standing: Standing;
  /** standingWords(): the same words the narrator is given. */
  words: string;
  /** The player's own character. */
  own: boolean;
  /** What reaching 0 Hit Points means for them now. */
  fate: Fate;
  /** They are down, and not out of it: what they are has them up again as their turn comes, or dead then (docs/rulebook.md R239). */
  wakes?: true;
}

/** What was so before and after an event, kept beside it for the screen. The story is never read from this. */
export interface Stood {
  before: Standing;
  after: Standing;
  max: number;
}

/** What can be done to someone's Hit Points by hand. */
export const HP_ACTIONS = [
  { id: "damage", name: "Damage", amount: true },
  { id: "heal", name: "Healing", amount: true },
  { id: "temp", name: "Temporary Hit Points", amount: true },
  { id: "set", name: "Set their Hit Points", amount: true },
  { id: "death-save", name: "Death Saving Throw", amount: false },
  { id: "aid", name: "First aid worked", amount: false },
  { id: "dead", name: "They are dead", amount: false },
  { id: "revive", name: "Bring them back to life", amount: true },
  // A berry of Goodberry (src/shared/rulebook-berries.ts): offered only where somebody holds one.
  { id: "berry", name: "Eat a berry", amount: false },
] as const;

export type HpAction = (typeof HP_ACTIONS)[number]["id"];

/** What the screen sends to change someone's Hit Points. */
export interface HpRequest {
  personId: number;
  action: HpAction;
  /** For "berry": whose berry it is. Left out, their own, or that of the first holder who would hand them one. */
  from?: number;
  amount?: number;
  kind?: DamageType | "";
  crit?: boolean;
  knockOut?: boolean;
}

export const DAMAGE_HIGH = 9999;

/** How hard a blow was, against what they have when uninjured. Words, because the narrator is never given a number of Hit Points. */
export function blowWords(taken: number, max: number): string {
  if (taken <= 0) return "no harm";
  if (taken * 4 < max) return "a light hurt";
  if (taken * 2 < max) return "a hard hurt";
  return "a grave hurt";
}

/**
 * The line an event leaves in the story, as the narrator reads it. It holds
 * no number of Hit Points: how hard a blow was and how they stand after it
 * are said in words, and the screen adds the numbers for the player.
 */
export function eventLine(e: BookEvent, stood: Stood): string {
  const { before, after, max } = stood;
  const now = standingWords(after, max);
  switch (e.type) {
    case "damage": {
      const what = e.kind ? `${e.kind} damage` : "damage";
      // What a Trait of theirs drinks in: "regains a number of Hit Points equal to the Lightning damage dealt".
      const drunk = !e.drinks || after.hp <= 0 ? "" : ` ${e.drinks.name}: ${e.who} drinks the ${e.drinks.kind} in${after.hp > before.hp || (e.taken > 0 && e.drinks.amount > 0) ? ", and it mends them" : ""}.`;
      if (e.taken <= 0) return `${e.who} takes ${what} and is not harmed by it at all.${drunk} ${e.who} is ${now}.`;
      const head = `${e.bled ? `${e.who} bleeds` : `${e.who} takes ${what}`}: ${blowWords(e.taken, max)}${e.crit ? ", from a Critical Hit" : ""}.${e.because.length > 0 ? ` ${e.because.join(" ")}` : ""}${drunk}${e.firm ? ` ${e.firm.name}. ${e.firm.says}` : ""}`;
      // Asked before "no worse than before": someone held at 1 Hit Point who was at 1 already has still spent what held them.
      if (enduredBy(before, e) === "ward") return `${head} It should have brought ${e.who} down, and it does not: Death Ward holds them at the last of their strength, and is over. ${e.who} is now ${now}.`;
      if (endures(before, e) && e.page) {
        return `${head} It should have brought ${e.who} down, and it does not: their name is written in ${pageWords(e)}, and its magic holds them at the last of their strength, once until ${e.page.by === e.personId ? "they have" : `${e.page.who} has`} had a long rest. ${e.who} is now ${now}.`;
      }
      if (endures(before, e)) return `${head} It should have brought ${e.who} down, and it does not: Relentless Endurance holds them at the last of their strength, once until they have had a long rest. ${e.who} is now ${now}.`;
      if (e.firm?.ok && after.state === "up") return `${head} It should have brought ${e.who} down, and it does not: they stay on their feet, at the last of their strength. ${e.who} is now ${now}.`;
      if (after.turned && e.turns) return `${head} ${turnsSays(e.who, e.turns.into)}`;
      if (e.lasts && after.state === "stable") {
        const { name, stops } = e.lasts;
        const ends = `${stops.join(" or ")} damage`;
        if (before.hp > 0) return `${head} ${e.who} falls, and is not dead. ${e.burnt ? `${name}: the ${ends} keeps their wounds open, and they die of them as their next turn comes.` : `${name}: they get up again as their next turn comes, unless ${ends} gets at them first.`}`;
        return `${head} ${e.who} was already down. ${e.burnt ? `${name}: the ${ends} keeps their wounds open, and they die of them as their next turn comes.` : `${name}: it makes no difference to them. Only ${ends} keeps them from getting up again.`}`;
      }
      if (after.hp === before.hp && after.state === before.state && after.failures === before.failures && !(e.knockOut && after.state === "out")) {
        return `${e.who} takes ${what}, and it does not get through to them. ${e.who} is ${now}, no worse than before.`;
      }
      if (after.state === "dead") return `${head} ${e.who} dies.${e.gone ? ` ${goneSays(e.who, e.gone)}` : ""}`;
      if (after.state === "out") return `${head} ${e.who} is knocked out: unconscious, alive, and not dying.`;
      if (after.state === "stable" && !after.spared && before.hp > 0) return `${head} ${e.who} falls: unconscious, and not dying.`;
      if (after.state === "stable" && after.spared) return `${head} ${e.who} is left unconscious at death's door and does not die: down, and no longer dying.`;
      if (after.state === "dying") {
        return before.hp > 0 ? `${head} ${e.who} falls: unconscious and dying.` : `${head} ${e.who} was already down, and is closer to death.`;
      }
      return `${head} ${e.who} is now ${now}.`;
    }
    case "heal": {
      const up = before.hp > 0 && before.state === "up";
      if (e.barred) return `Nothing heals ${e.who} now: ${e.barred} keeps their wounds open. ${e.who} is still ${now}.`;
      if (e.raised) return `${e.who} ${up ? "" : "comes round and "}is hardier for hours to come, and can take more harm before they fall. ${e.who} is now ${now}.`;
      return up ? `${e.who} is healed. ${e.who} is now ${now}.` : `${e.who} is healed and comes round. ${e.who} is now ${now}.`;
    }
    case "temp":
      return e.amount > 0 ? `${e.who} is shielded against the next harm that comes (it is not healing). ${e.who} is ${now}.` : `What shielded ${e.who} against harm is gone. ${e.who} is ${now}.`;
    case "set":
      return `Set by the player: ${e.who} is now ${now}.`;
    case "death-save": {
      const sums = [...(e.off ? [`minus ${e.off} for Exhaustion`] : []), ...(e.plus ? [`plus ${e.plus.amount} for ${e.plus.by}'s Aura of Protection`] : []), ...(e.bond ? [`plus ${e.bond} for Warding Bond`] : [])];
      const off = sums.length > 0 ? `, ${sums.join(", ")}, total ${deathSaveTotal(e)}` : "";
      const high = e.dice && e.dice.length > 1 ? Math.max(...e.dice) : 0;
      const fell = high > 0 ? `${e.dice!.join(" and ")} with Advantage (${e.better ?? "Defy Death"})${!e.better && high >= 18 && high < 20 ? `, and ${high} counts as a 20` : ""}` : `${e.rolled}`;
      const head = `Death Saving Throw for ${e.who}: d20 rolled ${fell}${e.lucky ? " (Luck: a 1 was rolled again)" : ""}${off}.`;
      if (after.state === "up") return `${head} ${e.who} comes round, on their feet again but only just.`;
      if (after.state === "dead") return `${head} Failed. ${e.who} dies.`;
      if (after.state === "stable") {
        return after.spared ? `${head} Failed. ${e.who} does not die: unconscious, at death's door, and no longer dying.` : `${head} Succeeded. ${e.who} is no longer dying: unconscious, and stable.`;
      }
      return `${head} ${deathSaved(e) ? "Succeeded" : "Failed"}. ${e.who} is still unconscious and dying.`;
    }
    case "aid":
      if (e.rested) return `${e.who} comes round. ${e.who} is now ${now}.`;
      if (e.by) return `${e.by} takes hold of ${e.who}: no longer dying, still unconscious.`;
      return before.state === "out" ? `First aid for ${e.who} worked: they come round.` : `First aid for ${e.who} worked: no longer dying, still unconscious.`;
    case "dead":
      return after.state === "dead" ? `${e.who} is dead.` : `${e.who} is left unconscious at death's door and does not die: down, and no longer dying.`;
    case "revive":
      return `${e.who} is brought back to life. ${e.who} is now ${now}.`;
    case "rest":
      if (e.barred) return `${e.who} has rested, and their wounds are as they were: ${e.barred} keeps them open. ${e.who} is ${now}.`;
      return before.state === "out" ? `${e.who} has slept it off and come round. ${e.who} is now ${now}.` : `${e.who} is rested and whole again. ${e.who} is now ${now}.`;
  }
}

/** The numbers of an event, for the player's screen only. */
export function eventNumbers(e: BookEvent, stood: Stood): string {
  const { after } = stood;
  const max = after.turned && e.type === "damage" && e.turns ? e.turns.max : stood.max;
  const left = after.state === "dead" ? "" : `${after.hp} of ${max} Hit Points${after.temp > 0 ? `, ${after.temp} temporary` : ""}`;
  const saves = after.state === "dying" ? `Death Saving Throws: ${after.successes} succeeded, ${after.failures} failed` : "";
  let did = "";
  if (e.type === "damage") did = `${e.bled ? `${e.taken} Hit Points lost` : e.taken === e.amount ? `${e.taken} damage` : `${e.amount} dealt, ${e.taken} taken`}${!endures(stood.before, e) ? "" : e.page ? `. Gift of the Protectors: 1 Hit Point instead of 0, and the page's magic is spent until ${e.page.who} finishes a Long Rest` : ". Relentless Endurance: 1 Hit Point instead of 0, and it is spent until a Long Rest"}`;
  else if (e.type === "heal") did = e.barred ? `No healing: ${e.barred}` : e.raised ? `Hit Points and their maximum ${e.raised} higher` : `${e.amount} healed`;
  else if (e.type === "temp") did = `${e.amount} Temporary Hit Points`;
  return [did, left, saves].filter(Boolean).join(". ");
}
