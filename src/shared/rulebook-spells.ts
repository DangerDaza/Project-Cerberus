// Playing by the rule book, the Full way: spells and spell slots. Shared by
// the server and the screen. Nothing here touches a world or throws a die.
//
// Three things are kept here. What a sheet says about someone's spellcasting
// (their spellcasting ability, their spell slots, the spells they have). What
// a spell asks of the dice, read from the spell's own sentences in the book:
// a spell attack, a saving throw, the damage or the healing. And how spell
// slots, uses and Concentration stand part way through a story, which is
// never stored: it is read back from the story's own lines, like Hit Points.
//
// Every table and number below is held against the book's data by the unit
// tests, section by section.

import { choseWords, EYEBITE } from "./rulebook-mind.ts";
import type { MetaDone, MetaView } from "./rulebook-metamagic.ts";
import type { Ended } from "./rulebook-restore.ts";
import type { Shots } from "./rulebook-shots.ts";
import type { Cost } from "./rulebook-turn.ts";
import type { Ability, RuleStatBlock, SpellEntry } from "./rulebook.ts";
import type { DamagePart, DamageRolled } from "./rulebook-attack.ts";
import { commandWord } from "./rulebook-command.ts";
import type { GoesOn } from "./rulebook-goes-on.ts";
import { imageSays, type ImageHit } from "./rulebook-image.ts";
import { DAMAGE_TYPES, type BookEvent, type DamageType, type Stood } from "./rulebook-full.ts";
import { CLASS_KEYS, type ClassKey } from "./rulebook-classkeys.ts";
import { covenFromStatBlock } from "./rulebook-coven.ts";
import { classLevel, slotLevel, type Classed } from "./rulebook-multi.ts";
import { ABILITIES, ABILITY_NAME, abilityFrom, abilityModifier, signed, type RollMode, type Sheet } from "./rulebook-play.ts";

// ---- spell slots ---------------------------------------------------------------------

/** Spell slots come in levels 1 to 9 (spells/casting-spells/spell-level/spell-slots). */
export const SLOT_LEVELS = 9;
export const CASTER_LEVEL_MAX = 20;

/**
 * The spell slots of a Bard, Cleric, Druid, Sorcerer or Wizard at each level,
 * 1 to 20: the columns "1" to "9" of each of those classes' Features table.
 */
export const FULL_CASTER_SLOTS: readonly (readonly number[])[] = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** The spell slots of a Paladin or Ranger at each level: the columns "1" to "5" of their Features tables. */
export const HALF_CASTER_SLOTS: readonly (readonly number[])[] = [
  [2],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];

/**
 * A Warlock's Pact Magic at each level: how many slots, and the one level they
 * all are (the columns "Spell Slots" and "Slot Level" of the Warlock Features
 * table; classes/warlock/warlock-class-features/level-1-pact-magic).
 */
export const PACT_SLOTS: readonly (readonly [count: number, level: number])[] = [
  [1, 1],
  [2, 1],
  [2, 2],
  [2, 2],
  [2, 3],
  [2, 3],
  [2, 4],
  [2, 4],
  [2, 5],
  [2, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [3, 5],
  [4, 5],
  [4, 5],
  [4, 5],
  [4, 5],
];

/**
 * The classes of the book that cast spells: each one's spellcasting ability
 * (the sentence "... is your spellcasting ability for your ... spells" of its
 * Spellcasting or Pact Magic feature) and which table its slots follow.
 */
export const CASTER_CLASSES: Record<string, { ability: Ability; slots: "full" | "half" | "pact"; section: string }> = {
  bard: { ability: "cha", slots: "full", section: "classes/bard/bard-class-features/level-1-spellcasting" },
  cleric: { ability: "wis", slots: "full", section: "classes/cleric/cleric-class-features/level-1-spellcasting" },
  druid: { ability: "wis", slots: "full", section: "classes/druid/druid-class-features/level-1-spellcasting" },
  paladin: { ability: "cha", slots: "half", section: "classes/paladin/paladin-class-features/level-1-spellcasting" },
  ranger: { ability: "wis", slots: "half", section: "classes/ranger/ranger-class-features/level-1-spellcasting" },
  sorcerer: { ability: "cha", slots: "full", section: "classes/sorcerer/sorcerer-class-features/level-1-spellcasting" },
  warlock: { ability: "cha", slots: "pact", section: "classes/warlock/warlock-class-features/level-1-pact-magic" },
  wizard: { ability: "int", slots: "full", section: "classes/wizard/wizard-class-features/level-1-spellcasting" },
};

const nine = (row: readonly number[]): number[] => Array.from({ length: SLOT_LEVELS }, (_, i) => row[i] ?? 0);
const levelOf = (level: number): number => Math.min(CASTER_LEVEL_MAX, Math.max(1, Math.round(level) || 1));

/** What a sheet says about someone's spellcasting. */
export interface Casting {
  /** Their spellcasting ability. */
  ability: Ability;
  /** Their level as a caster, 1 to 20: what a cantrip's damage grows by. */
  level: number;
  /** Spell slots of levels 1 to 9, in that order. They come back with a Long Rest. */
  slots: number[];
  /** Pact Magic: slots that are all of one level and come back with a Short or a Long Rest. */
  pact: { count: number; level: number } | null;
  /** The spell save DC, when it is given outright (a stat block prints it). Null: worked out by the book's sum. */
  dc: number | null;
  /** The spell attack bonus, when it is given outright. Null: worked out. */
  attack: number | null;
  spells: SheetSpell[];
  /** What a stat block casts as a Bonus Action, each for the spells that carry its name. Left out where there is none. */
  quick?: QuickCast[];
  /**
   * A Wizard's spellbook: the level 1+ spells in it, by name (src/shared/rulebook-spellbook.ts). Their prepared spells
   * are among `spells`; one that is only here can be cast as a Ritual, and prepared later. Left out on a sheet that keeps none.
   */
  spellbook?: string[];
}

/** One spell on a sheet. */
export interface SheetSpell {
  /** Its name in the rule book. */
  name: string;
  /**
   * How often it can be cast: 0 with a spell slot (a cantrip needs none), -1
   * at will, or a number of times a day (a stat block's "2/Day Each").
   */
  per: number;
  /** For a spell cast at will or by the day: the level it is cast at, when a stat block says ("level 3 version"). 0 for its own. */
  asLevel: number;
  /**
   * For a spell cast with a spell slot: how many times before a Long Rest it
   * can be cast without one ("You can also cast the spell once without
   * expending a spell slot"). Left out for none.
   */
  free?: number;
  /**
   * For somebody with levels in more than one class: the classes that give it, by key. "Each spell you prepare is
   * associated with one of your classes, and you use the spellcasting ability of that class when you cast the spell":
   * the first of these is that class.
   */
  of?: ClassKey[];
  /**
   * The ability this one is cast with, when it is not the class's: a spell a
   * species or a feat gives. `born`: it comes from there alone, and is no
   * spell of their class. Both are worked out when a sheet is played
   * (rulebook-played.ts) and never kept.
   */
  ability?: Ability;
  born?: true;
  /** The Bonus Action, Reaction or action of theirs that casts it, by name (`Casting.quick`, docs/rulebook.md R228, R231, R248). It is cast no other way. */
  quick?: string;
  /** One of a hag's Coven Magic, with the ability it is cast with: only with two other hags near (src/shared/rulebook-coven.ts, docs/rulebook.md R277). */
  coven?: Ability;
}

/**
 * A Bonus Action of a stat block that casts a spell: "Divine Aid (2/Day)" (docs/rulebook.md R228), or a Reaction that
 * does, as a Mage's "Protective Magic (3/Day)" (R231), or an action apart from Spellcasting, as a Dust Mephit's "Sleep
 * (1/Day)" (R248). Each of the spells it can cast carries its name, and they share how often it can be used.
 */
export interface QuickCast {
  name: string;
  /** So many times before a Long Rest. */
  day?: number;
  /** Once, until a d6 rolled as a turn of theirs begins comes up this or higher. */
  from?: number;
  /** Once, until they finish a Short or Long Rest. */
  rest?: true;
  /** It is a Reaction, taken when the spell says it is, and no Bonus Action. */
  reaction?: true;
  /** It is an action, and no Bonus Action. */
  action?: true;
  /** It is a Legendary Action, taken right after another creature's turn (docs/rulebook.md R252). */
  legend?: true;
  /** Only ever on themselves, or only ever on another. */
  on?: "self" | "other";
  /** "requiring no spell components": no voice, no hand and no thing. */
  still?: true;
  /** What its words say besides, which only the story can tell. */
  yours?: string;
}
export const QUICK_MOST = 6;

/** A list of them as a sheet keeps it, with whatever is not one left out. */
export function readQuickCasts(raw: unknown): QuickCast[] {
  const out: QuickCast[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    const q = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const name = typeof q.name === "string" ? q.name.trim().slice(0, 80) : "";
    const n = (v: unknown, low: number, high: number): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= low && v <= high ? v : undefined);
    if (name === "" || out.length >= QUICK_MOST || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
    const [day, from] = [n(q.day, 1, PER_DAY_MOST), n(q.from, 2, 6)];
    out.push({
      name,
      ...(day ? { day } : from ? { from } : q.rest === true ? { rest: true as const } : {}),
      ...(q.reaction === true ? { reaction: true as const } : q.action === true ? { action: true as const } : q.legend === true ? { legend: true as const } : {}),
      ...(q.on === "self" || q.on === "other" ? { on: q.on } : {}),
      ...(q.still === true ? { still: true as const } : {}),
      ...(typeof q.yours === "string" && q.yours.trim() !== "" ? { yours: q.yours.trim().slice(0, 600) } : {}),
    });
  }
  return out;
}
/** What one takes, in words: "a Bonus Action". */
export const quickTakes = (q: Pick<QuickCast, "reaction" | "action" | "legend">): string => (q.reaction ? "a Reaction" : q.action ? "an action" : q.legend ? "a Legendary Action" : "a Bonus Action");
/** How often one can be used, in words: "twice a day", or nothing for one that is there every turn. */
export const quickOften = (q: QuickCast): string =>
  q.day ? `${q.day === 1 ? "once" : q.day === 2 ? "twice" : `${q.day} times`} a day` : q.from ? `and then again after a d6 of ${q.from === 6 ? "6" : `${q.from} or higher`}` : q.rest ? "once before a rest" : "";

export const SPELLS_MOST = 90;
/** How many spells a sheet's spellbook holds at most, the ones copied in by hand among them. */
export const SPELLBOOK_MOST = 150;
export const SLOTS_MOST = 9;
export const PER_DAY_MOST = 9;
export const SPELL_DC_LOW = 1;
export const SPELL_DC_HIGH = 40;
/** What a sheet says of a spell that is cast so: "As a Bonus Action, Divine Aid: twice a day for all its spells". */
export function quickSays(casting: Pick<Casting, "quick" | "spells">, s: Pick<SheetSpell, "quick">): string {
  const q = casting.quick?.find((x) => x.name === s.quick);
  const often = q ? quickOften(q) : "";
  return `As ${q ? quickTakes(q) : "a Bonus Action"}, ${s.quick ?? ""}${often ? `: ${often}${casting.spells.filter((x) => x.quick === s.quick).length > 1 ? " for all its spells together" : ""}` : ""}`;
}

/** The spell slots a class of the book has at a level, or nothing for a class that casts none. */
export function slotsFor(classId: string, level: number): Pick<Casting, "ability" | "level" | "slots" | "pact"> | undefined {
  const c = CASTER_CLASSES[classId.trim().toLowerCase().replace(/^class:/, "")];
  if (!c) return undefined;
  const at = levelOf(level);
  if (c.slots === "pact") {
    const [count, slotLevel] = PACT_SLOTS[at - 1]!;
    return { ability: c.ability, level: at, slots: nine([]), pact: { count, level: slotLevel } };
  }
  return { ability: c.ability, level: at, slots: nine((c.slots === "full" ? FULL_CASTER_SLOTS : HALF_CASTER_SLOTS)[at - 1]!), pact: null };
}

/**
 * The spell slots of a whole character: those of their one class that casts, or with the Spellcasting feature from more
 * than one class those of the Multiclass Spellcaster table, which is the full caster's by another level. Pact Magic
 * stands apart from both (character-creation/multiclassing/class-features/spellcasting).
 */
export function slotsOfAll(c: Classed, own = false): Pick<Casting, "slots" | "pact"> {
  const together = slotLevel(c, own);
  const warlock = classLevel(c, "warlock");
  const one = CLASS_KEYS.find((k) => k !== "warlock" && CASTER_CLASSES[k] && classLevel(c, k) > 0);
  return {
    slots: together > 0 ? nine(FULL_CASTER_SLOTS[levelOf(together) - 1]!) : one ? slotsFor(one, classLevel(c, one))!.slots : nine([]),
    pact: warlock > 0 ? slotsFor("warlock", warlock)!.pact : null,
  };
}

/**
 * spells/casting-spells/effects/saving-throws: "Spell save DC = 8 + your
 * spellcasting ability modifier + your Proficiency Bonus". A stat block's own
 * number stands in its place.
 */
export function spellSaveDc(sheet: Pick<Sheet, "scores" | "proficiency">, casting: Pick<Casting, "ability" | "dc">): number {
  return casting.dc ?? 8 + abilityModifier(sheet.scores[casting.ability]) + sheet.proficiency;
}

/**
 * spells/casting-spells/effects/attack-rolls: "Spell attack modifier = your
 * spellcasting ability modifier + your Proficiency Bonus".
 */
export function spellAttackBonus(sheet: Pick<Sheet, "scores" | "proficiency">, casting: Pick<Casting, "ability" | "attack">): number {
  return casting.attack ?? abilityModifier(sheet.scores[casting.ability]) + sheet.proficiency;
}

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** Reads the spellcasting part of a sheet as it was sent in. A sheet with none sends nothing. */
export function readCasting(raw: unknown): { casting: Casting | undefined } | { problem: string } {
  if (raw === undefined || raw === null) return { casting: undefined };
  if (typeof raw !== "object") return { problem: "Spellcasting should be a spellcasting ability, spell slots and a list of spells." };
  const r = raw as Record<string, unknown>;
  const ability = ABILITIES.find((a) => a === r.ability);
  if (!ability) return { problem: "Say which ability they cast spells with." };
  const level = r.level === undefined || r.level === null ? 1 : whole(r.level);
  if (!(level >= 1 && level <= CASTER_LEVEL_MAX)) return { problem: `A caster's level should be a whole number from 1 to ${CASTER_LEVEL_MAX}.` };
  const slots = nine([]);
  if (r.slots !== undefined && r.slots !== null) {
    if (!Array.isArray(r.slots) || r.slots.length > SLOT_LEVELS) return { problem: "Spell slots should be nine numbers, for levels 1 to 9." };
    for (let i = 0; i < r.slots.length; i++) {
      const n = whole(r.slots[i]);
      if (!(n >= 0 && n <= SLOTS_MOST)) return { problem: `Spell slots of a level should be a whole number from 0 to ${SLOTS_MOST}.` };
      slots[i] = n;
    }
  }
  let pact: Casting["pact"] = null;
  if (r.pact !== undefined && r.pact !== null) {
    const p = r.pact as Record<string, unknown>;
    const count = whole(p.count);
    const slotLevel = whole(p.level);
    if (!(count >= 0 && count <= SLOTS_MOST)) return { problem: `Pact Magic slots should be a whole number from 0 to ${SLOTS_MOST}.` };
    if (count > 0) {
      if (!(slotLevel >= 1 && slotLevel <= SLOT_LEVELS)) return { problem: "Pact Magic slots have a level from 1 to 9." };
      pact = { count, level: slotLevel };
    }
  }
  const given = (v: unknown, low: number, high: number, what: string): number | null | { problem: string } => {
    if (v === undefined || v === null || v === "") return null;
    const n = whole(v);
    return n >= low && n <= high ? n : { problem: `${what} should be a whole number from ${low} to ${high}, or left empty to be worked out.` };
  };
  const dc = given(r.dc, SPELL_DC_LOW, SPELL_DC_HIGH, "A spell save DC");
  if (dc !== null && typeof dc === "object") return dc;
  const attack = given(r.attack, -10, 30, "A spell attack bonus");
  if (attack !== null && typeof attack === "object") return attack;
  const quick = readQuickCasts(r.quick);
  const spells: SheetSpell[] = [];
  if (r.spells !== undefined && r.spells !== null) {
    if (!Array.isArray(r.spells)) return { problem: "Spells should be a list." };
    if (r.spells.length > SPELLS_MOST) return { problem: `A sheet holds at most ${SPELLS_MOST} spells.` };
    for (const item of r.spells) {
      const s = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      const name = typeof s.name === "string" ? s.name.trim() : "";
      if (name === "") return { problem: "Every spell on a sheet needs its name." };
      if (name.length > 80) return { problem: "A spell's name is at most 80 letters." };
      if (spells.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { problem: `${name} is on the sheet twice.` };
      const per = s.per === undefined || s.per === null ? 0 : whole(s.per);
      if (!(per >= -1 && per <= PER_DAY_MOST)) return { problem: `How often ${name} can be cast should be with a spell slot, at will, or 1 to ${PER_DAY_MOST} times a day.` };
      const asLevel = s.asLevel === undefined || s.asLevel === null ? 0 : whole(s.asLevel);
      if (!(asLevel >= 0 && asLevel <= SLOT_LEVELS)) return { problem: `The level ${name} is cast at should be from 1 to 9, or left out.` };
      const free = s.free === undefined || s.free === null ? 0 : whole(s.free);
      if (!(free >= 0 && free <= PER_DAY_MOST)) return { problem: `How often ${name} can be cast without a spell slot should be 0 to ${PER_DAY_MOST} times before a Long Rest.` };
      const of = (Array.isArray(s.of) ? s.of : []).flatMap((k) => CLASS_KEYS.find((x) => x === k) ?? []);
      const by = typeof s.quick === "string" ? quick.find((q) => q.name === (s.quick as string).trim())?.name : undefined;
      const coven = per > 0 && !by ? ABILITIES.find((a) => a === s.coven) : undefined;
      spells.push({ name, per: by ? -1 : per, asLevel: per === 0 && !by ? 0 : asLevel, ...(coven ? { coven } : {}), ...(per === 0 && free > 0 && !by ? { free } : {}), ...(of.length > 0 ? { of: [...new Set(of)] } : {}), ...(by ? { quick: by } : {}) });
    }
  }
  const spellbook: string[] = [];
  if (r.spellbook !== undefined && r.spellbook !== null) {
    if (!Array.isArray(r.spellbook)) return { problem: "A spellbook should be a list of spells." };
    if (r.spellbook.length > SPELLBOOK_MOST) return { problem: `A spellbook on a sheet holds at most ${SPELLBOOK_MOST} spells.` };
    for (const item of r.spellbook) {
      const name = typeof item === "string" ? item.trim() : "";
      if (name === "") return { problem: "Every spell in a spellbook needs its name." };
      if (name.length > 80) return { problem: "A spell's name is at most 80 letters." };
      if (!spellbook.some((x) => x.toLowerCase() === name.toLowerCase())) spellbook.push(name);
    }
  }
  // One that no spell is left for is gone with the last of them.
  const casts = quick.filter((q) => spells.some((s) => s.quick === q.name));
  return { casting: { ability, level, slots, pact, dc, attack, spells, ...(casts.length > 0 ? { quick: casts } : {}), ...(Array.isArray(r.spellbook) ? { spellbook } : {}) } };
}

/** "Spell slots: 4 of level 1, 2 of level 2." and, for a Warlock, "Pact Magic: 2 of level 3." */
export function slotWords(c: Pick<Casting, "slots" | "pact">): string {
  const parts = c.slots.map((n, i) => (n > 0 ? `${n} of level ${i + 1}` : "")).filter((t) => t !== "");
  const out = [parts.length > 0 ? `Spell slots: ${parts.join(", ")}.` : "", c.pact ? `Pact Magic: ${c.pact.count} of level ${c.pact.level}.` : ""].filter((t) => t !== "");
  return out.length === 0 ? "No spell slots." : out.join(" ");
}

// ---- a stat block's Spellcasting -------------------------------------------------------

const ITALIC = /\*([^*]+)\*(?:\s*\(level (\d+) version\))?/g;

/**
 * What a stat block prints under "Spellcasting": the ability, the spell save
 * DC and attack bonus it states, and its spells by how often each can be cast
 * ("At Will", "2/Day Each", "1/Day"). A stat block has no spell slots.
 */
export function castingFromStatBlock(block: Pick<RuleStatBlock, "name" | "sections">): { casting?: Casting; notes: string[] } {
  const made = quickCasting(block);
  const coven = covenFromStatBlock(block, abilityFrom);
  if (!coven) return made;
  const casting: Casting = made.casting ?? { ability: coven.ability, level: 1, slots: nine([]), pact: null, dc: null, attack: null, spells: [] };
  const more = coven.spells.filter((name) => !casting.spells.some((s) => s.name.toLowerCase() === name.toLowerCase())).slice(0, SPELLS_MOST - casting.spells.length);
  return { ...made, casting: { ...casting, spells: [...casting.spells, ...more.map((name): SheetSpell => ({ name, per: 1, asLevel: 0, coven: coven.ability }))] } };
}

/** What is printed under "Spellcasting", with what its other actions cast. */
function quickCasting(block: Pick<RuleStatBlock, "name" | "sections">): { casting?: Casting; notes: string[] } {
  const made = printedCasting(block);
  const quick = quickFromStatBlock(block);
  if (quick.length === 0) return made;
  // "using the same spellcasting ability as Spellcasting", or an ability and a saving throw of its own where a stat
  // block has no Spellcasting.
  const own = quick.find((q) => q.ability !== undefined);
  const casting: Casting | undefined = made.casting ?? (own ? { ability: own.ability!, level: 1, slots: nine([]), pact: null, dc: own.dc ?? null, attack: null, spells: [] } : undefined);
  if (!casting) return made;
  const spells = [...casting.spells];
  const kept: QuickCast[] = [];
  for (const q of quick) {
    const more = q.spells.filter((x) => !spells.some((s) => s.name.toLowerCase() === x.name.toLowerCase()) && spells.length < SPELLS_MOST);
    if (more.length === 0) continue;
    spells.push(...more.map((x): SheetSpell => ({ name: x.name, per: -1, asLevel: x.asLevel, quick: q.cast.name })));
    kept.push(q.cast);
  }
  return { casting: { ...casting, spells, ...(kept.length > 0 ? { quick: kept } : {}) }, notes: made.notes };
}

/**
 * The Bonus Actions of a stat block that cast a spell, with the spells each is for: "The couatl casts *Bless*, *Lesser
 * Restoration*, or *Sanctuary*", its Reactions that do: "The mage casts *Counterspell* or *Shield* in response to
 * the spell's trigger", and its actions apart from Spellcasting: "The imp casts *Invisibility* on itself". `ability` and
 * `dc`: what it casts them with, where its words say so themselves. One that casts a spell twice over is not read.
 * Of its Legendary Actions those that cast a spell it has no other way, as "The lich casts *Fear*" (R252).
 */
export function quickFromStatBlock(block: Pick<RuleStatBlock, "sections">): { cast: QuickCast; spells: { name: string; asLevel: number }[]; ability?: Ability; dc?: number }[] {
  const out: ReturnType<typeof quickFromStatBlock> = [];
  for (const entry of block.sections.filter((s) => s.title === "Bonus Actions" || s.title === "Reactions" || s.title === "Actions" || s.title === "Legendary Actions").flatMap((s) => s.entries.map((e) => ({ ...e, reaction: s.title === "Reactions", action: s.title === "Actions", legend: s.title === "Legendary Actions" })))) {
    if (entry.action && (/^Spellcasting\b/.test(entry.name) || /\) twice\b/.test(entry.text))) continue;
    const said = /^The [\w ]+? (?:casts|touches another creature with its horn and casts) ([^.]+)\.\s*(.*)$/s.exec(entry.text.replace(/\u2019/g, "'").trim());
    if (!said || out.length >= QUICK_MOST) continue;
    const spells = [...said[1]!.matchAll(ITALIC)].map((m) => ({ name: m[1]!.trim(), asLevel: m[2] ? Number(m[2]) : 0 }));
    const name = entry.name.replace(/\u2019/g, "'");
    const day = /\((\d+)\/Day\)/.exec(name);
    const again = /\(Recharge ?(\d)(?:[\u2013-]6)?\)/.exec(name);
    const ability = abilityFrom(/using (\w+) as the spellcasting ability/.exec(said[1]!)?.[1] ?? "");
    const dc = /spell save DC (\d+)/.exec(said[1]!);
    if (spells.length === 0 || (!ability && !/using the same spellcasting ability as Spellcasting/.test(said[1]!))) continue;
    const yours = [/ and (the duration is [^.]+)$/.exec(said[1]!)?.[1]?.replace(/^the/, "The"), entry.legend ? "" : said[2]!.trim()].filter((x) => x).join(". ").replace(/\*/g, "");
    const [cast] = readQuickCasts([
      {
        name: name.replace(/\s*\(.*$/, ""),
        ...(day ? { day: Number(day[1]) } : again ? { from: Number(again[1]) } : /Recharge after a Short or Long Rest/.test(name) ? { rest: true } : {}),
        ...(entry.reaction ? { reaction: true } : entry.action ? { action: true } : entry.legend ? { legend: true } : {}),
        ...(/\* on itself\b/.test(said[1]!) ? { on: "self" } : /^The [\w ]+? touches another creature/.test(entry.text) ? { on: "other" } : {}),
        ...(/\brequiring no spell components\b/.test(said[1]!) ? { still: true } : {}),
        ...(yours !== "" ? { yours } : {}),
      },
    ]);
    if (cast) out.push({ cast, spells, ...(ability ? { ability } : {}), ...(dc ? { dc: Number(dc[1]) } : {}) });
  }
  return out;
}

/** What is printed under "Spellcasting" itself. */
function printedCasting(block: Pick<RuleStatBlock, "name" | "sections">): { casting?: Casting; notes: string[] } {
  const notes: string[] = [];
  for (const section of block.sections) {
    for (const entry of section.entries) {
      if (!/^Spellcasting\b/.test(entry.name)) continue;
      const head = entry.text.split("\n")[0] ?? "";
      const ability = abilityFrom(/using (\w+) as (?:the )?spellcasting ability/.exec(head)?.[1] ?? "");
      if (!ability) {
        notes.push(`The rule book's Spellcasting for ${block.name} names no spellcasting ability, so it was left off the sheet.`);
        continue;
      }
      const dc = /spell save DC (\d+)/.exec(head);
      const attack = /([+-]\d+) to hit with spell attacks/.exec(head);
      const spells: SheetSpell[] = [];
      for (const line of entry.text.split("\n").slice(1)) {
        const label = /^\*\*([^*]+?):?\*\*:?/.exec(line.trim());
        if (!label) continue;
        const day = /^(\d+)\/Day/i.exec(label[1]!);
        const per = /^At Will/i.test(label[1]!) ? -1 : day ? Number(day[1]) : Number.NaN;
        if (Number.isNaN(per)) continue;
        for (const m of line.slice(label[0].length).matchAll(ITALIC)) {
          const name = m[1]!.trim();
          if (spells.some((s) => s.name.toLowerCase() === name.toLowerCase()) || spells.length >= SPELLS_MOST) continue;
          spells.push({ name, per: Math.min(PER_DAY_MOST, per), asLevel: m[2] ? Number(m[2]) : 0 });
        }
      }
      return {
        casting: { ability, level: 1, slots: nine([]), pact: null, dc: dc ? Number(dc[1]) : null, attack: attack ? Number(attack[1]) : null, spells },
        notes,
      };
    }
  }
  return { notes };
}

// ---- what a spell asks of the dice -----------------------------------------------------

/** Dice a spell rolls: so many dice, a fixed amount, and whether the caster's spellcasting ability modifier is added. */
export interface SpellDice {
  count: number;
  sides: number;
  plus: number;
  kind: DamageType | "";
  mod: boolean;
}

/**
 * What the app rolls for a spell, read from the spell's own sentences. Null
 * for a spell the app only casts: its slot is spent and the rest is told.
 */
export interface SpellEffect {
  /** A spell attack against each target's Armor Class. */
  attack: "melee" | "ranged" | null;
  /** The saving throw each target makes against the caster's spell save DC. */
  save: Ability | null;
  /** Half the damage on a successful save, or on a miss where a spell attack says so. Otherwise none. */
  half: boolean;
  /**
   * When the saving throw is made. "cast": at the casting. "later": in a
   * moment the spell names afterwards, so a casting rolls nothing and "It is
   * already cast" rolls it then. "end": when the spell ends.
   */
  when: "cast" | "later" | "end";
  /** Dealt on a hit, or on a failed save. Empty when the app rolls only the attack or the saving throw. */
  damage: SpellDice[];
  heal: SpellDice | null;
  /** More for each spell slot level above the spell's own: dice or an amount added to the damage or the healing. */
  perSlot: { count: number; sides: number; plus: number; kind: DamageType | ""; all: boolean } | null;
  /** A cantrip's damage grows by this many dice at caster levels 5, 11 and 17. */
  cantrip: { count: number; sides: number } | null;
  /** It strikes with no roll at all: Magic Missile's darts (src/shared/rulebook-shots.ts). */
  sure?: true;
}

const TYPE = DAMAGE_TYPES.join("|");
const DICE = String.raw`(\d+)d(\d+)(?: \+ (\d+))?`;
const DAMAGE = String.raw`${DICE} (?:(${TYPE}) )?damage(?: of the chosen type)?`;
const ABIL = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";

const part = (m: RegExpExecArray | RegExpMatchArray, at: number, mod = false): SpellDice => ({
  count: Number(m[at]),
  sides: Number(m[at + 1]),
  plus: m[at + 2] ? Number(m[at + 2]) : 0,
  kind: (m[at + 3] as DamageType | undefined) ?? "",
  mod,
});

function attackDamage(text: string): SpellDice[] {
  const hit = text.indexOf("On a hit");
  if (hit < 0) return [];
  const sentence = text.slice(hit, hit + 400).split(/\.(?:\s|$)/)[0] ?? "";
  const equal = new RegExp(String.raw`takes (${TYPE}) damage equal to (\d+)d(\d+) plus your spellcasting ability modifier`).exec(sentence);
  if (equal) return [{ count: Number(equal[2]), sides: Number(equal[3]), plus: 0, kind: equal[1] as DamageType, mod: true }];
  const plain = new RegExp(String.raw`takes ${DAMAGE}`).exec(sentence);
  return plain ? [part(plain, 1)] : [];
}

/**
 * The damage a saving throw decides, and where in the text it is said: the
 * first a spell names, in whichever of the forms (Storm of Vengeance strikes
 * with thunder when it appears and with lightning two turns later). The book
 * leaves the "a" out of "on a failed save" twice.
 */
function saveDamage(text: string): { parts: SpellDice[]; from: number; to: number } {
  const second = String.raw`(?: and ${DAMAGE})?`;
  const forms = [
    new RegExp(String.raw`tak(?:ing|es?) ${DAMAGE}${second} on (?:a )?failed save`),
    new RegExp(String.raw`saving throw or take ${DAMAGE}${second}`),
    new RegExp(String.raw`[Oo]n (?:a )?failed save, [^.]*?takes? ${DAMAGE}${second}`),
  ];
  let first: RegExpExecArray | null = null;
  for (const form of forms) {
    const m = form.exec(text);
    if (m && (!first || m.index < first.index)) first = m;
  }
  if (!first) return { parts: [], from: -1, to: -1 };
  return { parts: first[5] ? [part(first, 1), part(first, 5)] : [part(first, 1)], from: first.index, to: first.index + first[0].length };
}

/**
 * The saving throws a spell's text asks of its targets, each with where it is
 * said. "Advantage on Strength saving throws" is not one, and neither is a
 * saving throw against a number the spell fixes itself ("a DC 15 Intelligence
 * saving throw"), which is not made against the caster's spell save DC.
 */
function savesIn(text: string): { ability: Ability; at: number }[] {
  const out: { ability: Ability; at: number }[] = [];
  for (const m of text.matchAll(new RegExp(String.raw`(DC \d+ )?(${ABIL}) saving throw(?!s)`, "g"))) {
    const ability = abilityFrom(m[2]!);
    if (ability && !m[1]) out.push({ ability, at: m.index });
  }
  return out;
}

/**
 * Spells whose first saving throw is not made at the casting, by the book's
 * own words for when it is. The target of Sanctuary makes none, whoever
 * strikes at them does; the Stunned target of Power Word Stun makes one at the
 * end of its turns and none against the word itself.
 */
export const SAVED_LATER: readonly { words: string; when: "later" | "end" }[] = [
  // Power Word Stun, Searing Smite.
  { words: "makes a Constitution saving throw at the end of each of its turns", when: "later" },
  { words: "At the start of each of its turns until the spell ends, the target takes", when: "later" },
  // Sanctuary, Holy Aura.
  { words: "any creature who targets the warded creature", when: "later" },
  { words: "hits an affected creature with a melee attack roll", when: "later" },
  // Forcecage, Magic Circle.
  { words: "If the creature tries to use teleportation or interplanar travel to", when: "later" },
  // Detect Thoughts, Dispel Evil and Good, Magic Jar, Dragon's Breath.
  { words: "If you probe deeper, the target makes a Wisdom saving throw", when: "later" },
  { words: "As a Magic action, you target one creature you can see within 5 feet of you that has one of the creature types above", when: "later" },
  { words: "You can attempt to possess any Humanoid within 100 feet of you", when: "later" },
  { words: "the target can take a Magic action to exhale", when: "later" },
  // Delayed Blast Fireball.
  { words: "When the spell ends, the bead explodes", when: "end" },
];

/**
 * Spells whose casting strikes nobody, by the book's own words for the blow: it is a Magic action of its own, taken
 * with what the casting put in their hand. Produce Flame, Flame Blade (docs/rulebook.md R246).
 */
export const STRIKES_LATER: readonly string[] = ["you can take a Magic action to hurl fire", "As a Magic action, you can make a melee spell attack"];

/** When the first saving throw a spell names is made: read from what is said before it, and in its own sentence. */
function savedWhen(text: string, at: number): SpellEffect["when"] {
  const stop = text.indexOf(".", at);
  const said = stop < 0 ? text : text.slice(0, stop);
  return SAVED_LATER.find((l) => said.includes(l.words))?.when ?? "cast";
}

function healing(text: string): SpellDice | null {
  const equal = /regains? (?:a number of )?Hit Points equal to (\d+)d(\d+)(?! plus the spell)( plus your spellcasting ability modifier)?/.exec(text);
  if (equal) return { count: Number(equal[1]), sides: Number(equal[2]), plus: 0, kind: "", mod: !!equal[3] };
  const plain = /regains? (\d+)d(\d+)(?: \+ (\d+))? Hit Points/.exec(text);
  if (plain) return { count: Number(plain[1]), sides: Number(plain[2]), plus: plain[3] ? Number(plain[3]) : 0, kind: "", mod: false };
  const flat = /restoring (\d+) Hit Points/.exec(text);
  return flat ? { count: 0, sides: 0, plus: Number(flat[1]), kind: "", mod: false } : null;
}

const CONDITION_NAMES = "Blinded|Charmed|Deafened|Frightened|Grappled|Incapacitated|Paralyzed|Petrified|Poisoned|Prone|Restrained|Stunned|Unconscious";
// "must succeed on a Wisdom saving throw or have the Charmed condition", "or drop whatever it is holding and have
// the Frightened condition", "On a failed save, the target has the Charmed condition", "takes 10d10 Psychic damage
// and has the Frightened condition". Each inside one sentence.
const GIVEN = new RegExp(String.raw`(?:saving throw or |On a failed save,? )[^.]*?\b(?:have|has) the (${CONDITION_NAMES}) condition`, "g");

/**
 * The book's conditions a spell's saving throw is made to avoid, by key, read
 * from its text: only the two regular forms above, where the text itself says
 * a failed save gives the condition. So a saving throw against Fear is one "to
 * avoid or end the Frightened condition", which a Halfling's Brave reads. A
 * condition a spell only speaks of (Calm Emotions suppresses Charmed) is not one.
 */
export function spellConditions(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(GIVEN)) {
    const key = (m[1] ?? "").toLowerCase();
    if (key !== "" && !out.includes(key)) out.push(key);
  }
  return out.slice(0, 3);
}

/**
 * Reads what a spell asks of the dice from its text in the book. Only the
 * book's regular forms are read: "Make a ranged spell attack ... On a hit, the
 * target takes 1d10 Fire damage", "makes a Dexterity saving throw, taking 8d6
 * Fire damage on a failed save or half as much damage on a successful one",
 * "regains a number of Hit Points equal to 2d8 plus your spellcasting ability
 * modifier". Anything else a spell does is left as the book wrote it.
 */
export function spellEffect(entry: Pick<SpellEntry, "level" | "scaling">, text: string): SpellEffect | null {
  const made = /[Mm]ake (?:a|one) (melee|ranged) spell attack/.exec(text);
  const attack = made ? (made[1] as "melee" | "ranged") : null;
  const saves = attack ? [] : savesIn(text);
  // The first saving throw a spell names is the one a casting asks for. Damage said after another belongs to that
  // one, which comes later or in another case (Earthquake's falling buildings), and is not this casting's.
  const save = saves[0]?.ability ?? null;
  const found = saves.length > 0 ? saveDamage(text) : { parts: [], from: -1, to: -1 };
  const bySave = found.parts.length > 0 && (saves[1] === undefined || saves[1].at > found.to) ? found : { parts: [], from: -1, to: -1 };
  const damage = attack ? attackDamage(text) : bySave.parts;
  let heal = attack ? null : healing(text);
  // A spell that both harms and heals (one or the other, as its caster chooses) is not guessed at.
  if (heal && damage.length > 0) return null;
  if (heal && save) heal = null;
  if (!attack && !save && !heal) return null;

  // Half is said for the saving throw in hand, so before the text goes on to another.
  const half = attack
    ? /On a miss, [^.]*half as much/.test(text)
    : damage.length > 0 && /half as much damage|half the initial damage/.test(text.slice(bySave.from, saves[1]?.at ?? text.length));

  const scaling = entry.scaling ?? "";
  let perSlot: SpellEffect["perSlot"] = null;
  let cantrip: SpellEffect["cantrip"] = null;
  if (damage.length > 0) {
    const both = new RegExp(String.raw`The (?:${TYPE}) damage and the (?:${TYPE}) damage increase by (\d+)d(\d+) for each spell slot level above`).exec(scaling);
    const whose = String.raw`(?: \(both initial and later\)| of the Clenched Fist| the wall deals when it appears)?`;
    const more =
      new RegExp(String.raw`[Tt]he (?:(${TYPE}) )?(?:base |initial )?damage${whose} increases by (\d+)d(\d+)(?: and the damage [^.]*)? for (?:each spell|every) slot level above`).exec(scaling) ??
      /Both types of damage increase by ()(\d+)d(\d+) for each spell slot level above/.exec(scaling);
    if (both) perSlot = { count: Number(both[1]), sides: Number(both[2]), plus: 0, kind: "", all: true };
    else if (more && (!more[1] || damage.some((d) => d.kind === more[1]))) {
      perSlot = { count: Number(more[2]), sides: Number(more[3]), plus: 0, kind: (more[1] as DamageType | undefined) ?? "", all: false };
    }
    const grows = /Cantrip Upgrade\. The damage increases by (\d+)d(\d+) when you reach levels 5/.exec(scaling);
    if (grows && entry.level === 0) cantrip = { count: Number(grows[1]), sides: Number(grows[2]) };
  }
  if (heal) {
    const dice = /healing increases by (\d+)d(\d+) for each spell slot level above/.exec(scaling);
    const flat = /healing increases by (\d+) for each spell slot level above/.exec(scaling);
    if (dice) perSlot = { count: Number(dice[1]), sides: Number(dice[2]), plus: 0, kind: "", all: false };
    else if (flat) perSlot = { count: 0, sides: 0, plus: Number(flat[1]), kind: "", all: false };
  }
  const when = save && saves[0] ? savedWhen(text, saves[0].at) : attack && STRIKES_LATER.some((w) => text.includes(w)) ? "later" : "cast";
  return { attack, save, half, when, damage, heal, perSlot, cantrip };
}

/**
 * The spell slot level from which a spell needs no Concentration any more, or
 * 0 when it needs it at every level: "If you use a level 5+ spell slot, the
 * spell doesn't require Concentration" (Bestow Curse), "without requiring
 * Concentration, if cast with a level 4+ spell slot" (Major Image).
 */
export function concentrationFreeFrom(entry: Pick<SpellEntry, "concentration" | "scaling">): number {
  const said = entry.scaling ?? "";
  const m = /level (\d)\+ spell slot, the spell doesn[’']t require Concentration/.exec(said) ?? /without requiring Concentration, if cast with a level (\d)\+ spell slot/.exec(said);
  return entry.concentration && m ? Number(m[1]) : 0;
}

/**
 * A spell's heading in one line, for a list where spells are chosen by name:
 * "Evocation. Action; 150 feet; Instantaneous." The casting time is cut at
 * its first comma, where the book goes on to say when a Reaction is taken;
 * the spell's own words say the rest.
 */
export function spellFacts(entry: Pick<SpellEntry, "school" | "castingTime" | "range" | "duration">): string {
  const time = entry.castingTime.split(",")[0]!.trim();
  return `${entry.school}. ${[time, entry.range, entry.duration].filter((x) => x !== "").join("; ")}.`;
}

/**
 * How long a spell lasts when it is cast with a slot of this level, written
 * the way the book writes a duration: "Concentration, up to 10 minutes" for
 * Bestow Curse from a level 4 slot, "8 hours" from a level 5 one, "Until
 * dispelled" from a level 9 one. Twelve of the book's spells last longer from
 * a higher slot. For every other, and for a slot that is not known (0), it is
 * the duration in the spell's heading.
 */
export function lastsWith(entry: Pick<SpellEntry, "level" | "duration" | "concentration" | "scaling">, slot: number): string {
  const said = entry.scaling ?? "";
  if (slot <= entry.level || said === "") return entry.duration;
  // "The duration increases by 1 hour for each spell slot level above 3."
  const more = /duration increases by (\d+) hours? for each spell slot level above (\d)/.exec(said);
  const hours = /^(\d+) hours?$/.exec(entry.duration);
  if (more && hours) return `${Number(hours[1]) + Number(more[1]) * (slot - Number(more[2]))} hours`;

  const free = concentrationFreeFrom(entry);
  const held = entry.concentration && (free === 0 || slot < free);
  const written = (time: string): string => (held ? `Concentration, up to ${time}` : time);
  const from = (low: string, high: string | undefined, plus: string | undefined): boolean => slot >= Number(low) && (plus === "+" || slot <= Number(high ?? low));
  // "level 5 (up to 10 minutes), 6 (up to 1 hour), or 7+ (up to 8 hours)", "a level 9 spell slot (up to 8 hours)"
  if (/last longer|duration is longer|duration increases with/.test(said)) {
    for (const m of said.matchAll(/(\d)(?:[–-](\d)|(\+))?(?: spell slot)? \((?:up to )?(\d+ (?:minutes?|hours?|days?))\)/g)) {
      if (from(m[1]!, m[2], m[3])) return written(m[4]!);
    }
  }
  // "using a level 4 spell slot, you can maintain Concentration on it for up to 10 minutes"
  const kept = /level (\d) spell slot, you can maintain Concentration on it for up to (\d+ (?:minutes?|hours?))/.exec(said);
  if (kept && held && from(kept[1]!, undefined, undefined)) return written(kept[2]!);
  // "8 hours (level 5-6 slot) or 24 hours (level 7-8 slot)"
  for (const m of said.matchAll(/(\d+ hours?) \(level (\d)(?:[–-](\d))? slot\)/g)) {
    if (from(m[2]!, m[3], undefined)) return written(m[1]!);
  }
  // "If you use a level 7 or 8 spell slot, the duration is 365 days."
  const days = /level (\d) or (\d) spell slot, the duration is (\d+ days)/.exec(said);
  if (days && from(days[1]!, days[2], undefined)) return written(days[3]!);
  if (/level 9 spell slot, the spell lasts until it is ended by one of the spells mentioned/.test(said) && slot === 9) return "Until one of the spells named here ends it";
  return free > 0 && !held ? "Until dispelled" : entry.duration;
}

/** The tier a cantrip has reached: 0 below level 5, then 1, 2 and 3 at levels 5, 11 and 17 (the "Cantrip Upgrade" lines). */
export function cantripTier(casterLevel: number): number {
  return casterLevel >= 17 ? 3 : casterLevel >= 11 ? 2 : casterLevel >= 5 ? 1 : 0;
}

/**
 * How far a spell reaches for a caster of this level, in the book's own way of writing a range. Its own range, but
 * for a cantrip whose upgrade is its range: spells/spell-descriptions/spare-the-dying, "The range doubles when you
 * reach levels 5 (30 feet), 11 (60 feet), and 17 (120 feet)."
 */
export function rangeAt(entry: Pick<SpellEntry, "level" | "range" | "scaling">, casterLevel: number): string {
  const feet = /^(\d+) feet$/.exec(entry.range.trim());
  if (entry.level !== 0 || !feet || !/The range doubles when you reach levels 5/.test(entry.scaling ?? "")) return entry.range;
  return `${Number(feet[1]) * 2 ** cantripTier(casterLevel)} feet`;
}

/**
 * The dice of one casting: the spell's own, with what a higher spell slot or
 * a cantrip's level adds, and the caster's spellcasting ability modifier put
 * in where the spell says "plus your spellcasting ability modifier".
 * `above` is how many levels the slot is above the spell's own.
 */
export function effectDice(effect: SpellEffect, opts: { above: number; casterLevel: number; modifier: number }): { damage: DamagePart[]; heal: DamagePart | null } {
  const above = Math.max(0, opts.above);
  const tier = effect.cantrip ? cantripTier(opts.casterLevel) : 0;
  const grown = (d: SpellDice, first: boolean, healing: boolean): DamagePart => {
    let count = d.count;
    let plus = d.plus + (d.mod ? opts.modifier : 0);
    const s = effect.perSlot;
    if (s && above > 0 && (healing || s.all || (s.kind ? s.kind === d.kind : first))) {
      if (s.sides === d.sides || d.sides === 0) count += s.count * above;
      plus += s.plus * above;
    }
    if (effect.cantrip && first && effect.cantrip.sides === d.sides) count += effect.cantrip.count * tier;
    return { count, sides: d.sides === 0 && count > 0 ? (s?.sides ?? 0) : d.sides, plus, kind: d.kind };
  };
  return {
    damage: effect.damage.map((d, i) => grown(d, i === 0, false)),
    heal: effect.heal ? grown(effect.heal, true, true) : null,
  };
}

const diceWords = (p: DamagePart): string => {
  const dice = p.count > 0 ? `${p.count}d${p.sides}` : "";
  const plus = p.count > 0 ? (p.plus > 0 ? ` + ${p.plus}` : p.plus < 0 ? ` - ${Math.abs(p.plus)}` : "") : String(p.plus);
  return `${dice}${plus}${p.kind ? ` ${p.kind}` : ""}`;
};

/** What the app will roll for a casting, in a line for the Cast panel. Empty when it rolls nothing. */
export function effectWords(effect: SpellEffect | null, dice: { damage: DamagePart[]; heal: DamagePart | null }, numbers: { dc: number; bonus: number }): string {
  if (!effect) return "";
  const damage = dice.damage.map(diceWords).join(" and ");
  if (effect.attack) {
    const head = `A ${effect.attack} spell attack, ${signed(numbers.bonus)} to hit, against each target.`;
    return damage ? `${head} On a hit: ${damage} damage${effect.half ? ", half on a miss" : ""}.` : `${head} The app rolls the attack only.`;
  }
  if (effect.sure) return `No roll: each one strikes for ${damage} damage.`;
  if (effect.save) {
    const head = `Each target makes a ${ABILITY_NAME[effect.save]} saving throw against ${numbers.dc}.`;
    if (!damage) return `${head} The app rolls the saving throw only.`;
    return `${head} ${damage} damage, rolled once for all of them, ${effect.half ? "half on a success" : "none on a success"}.`;
  }
  if (damage) return `${damage} damage, with no roll of theirs.`;
  return dice.heal ? `Each target regains ${diceWords(dice.heal)} Hit Points.` : "";
}

// ---- Concentration ---------------------------------------------------------------------

/**
 * rules-glossary/rules-definitions/concentration: "The DC equals 10 or half
 * the damage taken (round down), whichever number is higher, up to a maximum
 * DC of 30."
 */
export function concentrationDc(damage: number): number {
  return Math.min(30, Math.max(10, Math.floor(damage / 2)));
}

/** Concentration at stake: a Constitution saving throw after damage, or its end without one. */
export interface Held {
  personId: number;
  who: string;
  /** The spell they were concentrating on. */
  spell: string;
  /**
   * Damage: a saving throw was made. Fell: it ended with no roll of its own, because they are down or dead, or because
   * a spell's saving throw that failed ends it (Sleet Storm). Stopped: they let it go.
   */
  why: "damage" | "fell" | "stopped";
  mode: RollMode;
  /** The d20s thrown. None when no saving throw was made. */
  dice: number[];
  bonus: number;
  penalty: number;
  dc: number;
  kept: boolean;
  because: string[];
}

const heldUsed = (h: Pick<Held, "dice" | "mode">): number => (h.mode === "advantage" ? Math.max(...h.dice) : h.mode === "disadvantage" ? Math.min(...h.dice) : (h.dice[0] ?? 0));

/** One line about Concentration, for the story and the narrator. No game word but the spell's name. */
export function heldLine(h: Held): string {
  if (h.why === "stopped") return `${h.who} stops concentrating on ${h.spell}. It ends.`;
  if (h.why === "fell") return `${h.who} is no longer concentrating on ${h.spell}. It ends.`;
  return h.kept ? `${h.who} keeps concentrating on ${h.spell}.` : `${h.who} loses concentration on ${h.spell}. It ends.`;
}

/** The saving throw behind it, for the player's screen. */
export function heldNumbers(h: Held): string {
  if (h.dice.length === 0) return "";
  const used = heldUsed(h);
  const two = h.dice.length === 2 ? ` (the ${h.mode === "advantage" ? "higher" : "lower"} of ${h.dice[0]} and ${h.dice[1]})` : "";
  const net = h.bonus - h.penalty;
  return `Concentration, a Constitution saving throw: d20 ${used}${two} ${net < 0 ? "-" : "+"} ${Math.abs(net)} = ${used + net} against ${h.dc}.`;
}

// ---- one casting, as it was made -------------------------------------------------------

/**
 * How a casting is paid for. "again" is not a new casting: a spell already
 * cast does its work once more (a lasting spell's next round, a second ray),
 * and nothing is spent.
 */
export type CastHow = "cantrip" | "slot" | "pact" | "will" | "day" | "ritual" | "again";

/** How a casting came out for one target. */
export interface CastResult {
  targetId: number;
  target: string;
  /** `image`: the attack roll hit, and a duplicate of a Mirror Image was hit instead; `hit` is then false (docs/rulebook.md R103). */
  attack?: { how: "melee" | "ranged"; mode: RollMode; dice: number[]; bonus: number; penalty: number; ac: number; hit: boolean; crit: boolean; because: string[]; image?: ImageHit };
  save?: { ability: Ability; mode: RollMode; dice: number[]; bonus: number; penalty: number; dc: number; success: boolean; because: string[] };
  /** The damage dealt to them before their defences: the dice as rolled, halved on a successful save where the spell says so. */
  damage: DamageRolled[];
  /** What happened to their Hit Points, and how they stood before and after. */
  book?: BookEvent;
  stood?: Stood;
  /** Their own Concentration, when this hurt them while they held a spell. */
  held?: Held;
  /** What the caster's class added, in words for the player: a Life Domain Cleric's Disciple of Life. */
  more?: string;
  /** How many darts struck them with no roll, by the book's word for one; `stopped` when something of theirs let none through. */
  sure?: { one: string; count: number; stopped?: string };
  /** The condition the spell ended on them, or that it ended none (src/shared/rulebook-restore.ts; docs/rulebook.md R121). */
  ended?: Ended;
  /** Every condition it ended on them, by key: Power Word Heal, Mass Heal, Heal (src/shared/rulebook-power.ts). */
  freed?: readonly string[];
  /**
   * The hit the spell was cast after and went with (src/shared/rulebook-on-hit.ts; docs/rulebook.md R134): the
   * attack's name, and `crit` when the hit was a Critical Hit and the spell's own dice were rolled twice for it.
   */
  strike?: { with: string; crit?: true; missed?: true };
}

/** One casting, kept with the dice line it made. */
export interface CastRoll {
  personId: number;
  who: string;
  /** The spell's name in the rule book. */
  spell: string;
  /** The spell's own level; 0 for a cantrip. */
  level: number;
  how: CastHow;
  /** The level of the spell slot spent, or the level it was cast at. 0 for a cantrip. */
  slot: number;
  concentration: boolean;
  /** A boon of theirs left the slot unspent. */
  recalled?: true;
  /** Whom it was cast at and glanced off, or flew `back` from at its caster (a Tarrasque's shell; docs/rulebook.md R288). */
  glanced?: { target: string; back?: true }[];
  /** It was cast outdoors in a storm, and does more damage for as long as it lasts (Call Lightning). */
  storm?: true;
  /** The Bonus Action of a stat block it was cast by: "Divine Aid". Or the Reaction: "Protective Magic". */
  quick?: string;
  quickReaction?: true;
  /** That was an action (docs/rulebook.md R248). */
  quickAction?: true;
  /** Or it was a Legendary Action. */
  quickLegend?: true;
  /**
   * It ended as it was cast, by its own words: everyone it was cast at made the saving throw (Ensnaring Strike's "On
   * a successful save, the vines shrivel away, and the spell ends"). Nobody concentrates on it.
   */
  over?: true;
  /** It was cast with the Ready action and nothing of it is done yet: what it is held back for, in words (src/shared/rulebook-ready.ts). */
  readied?: string;
  /** It was readied before and is let go of now: why, in words. Nothing is spent on it but the Reaction. */
  released?: string;
  /** The spell whose Concentration this casting ended, when they held another. */
  dropped: string;
  dc: number;
  bonus: number;
  /** The dice rolled once for everyone, for a spell with a saving throw or one that heals. */
  rolled: DamageRolled[];
  results: CastResult[];
  /** What the caster's class did to the casting, a line each, for the player's screen: Empowered Evocation, Blessed Healer, Overchannel. */
  own?: string[];
  /**
   * What the spell would have left on somebody and did not, because they cannot have it, a sentence each: "Walter
   * Brask cannot be Poisoned: Immunity." They are in `own` too; here they stand apart, for the line's short words.
   */
  off?: string[];
  /** What was chosen with the casting, where the spell's words ask for a choice: Guidance's skill, Resistance's damage type, Hex's ability. */
  choice?: string;
  /** For Animal Shapes: a form of their own for some of those it is cast on, by person. */
  choices?: Record<number, string>;
  /** The familiar that came with it, and the form it was given (src/shared/rulebook-familiar.ts). */
  familiar?: { personId: number; form: string };
  /** No casting and no roll: the spell, held already, is put on another creature (Hex, Hunter's Mark). */
  moves?: true;
  /** The spell, held already, fills an area its caster moved with this (Moonbeam): what the move did, in the app's sentence. */
  steered?: string;
  /** A Sorcerer's Metamagic on this casting, an option each (src/shared/rulebook-metamagic.ts). */
  meta?: MetaDone[];
  /** Whose space it was cast from, by a Warlock's Gaze of Two Minds. */
  from?: string;
  /**
   * It was cast with no Verbal component: the spell has none, or Subtle Spell took it away. Whoever was hidden is
   * hidden still, unless the spell made an attack roll (rules-glossary/rules-definitions/hide-action).
   */
  silent?: true;
  /**
   * The spell failed as it was cast, and did nothing: by what, and the d100 that said so (Slow, and a spell with a
   * Somatic component). What the casting cost is spent all the same.
   */
  fizzled?: { source: string; roll: number };
  /**
   * A ward turned the spell from whoever it was cast at, and it did nothing (Sanctuary; docs/rulebook.md R102). What
   * the casting cost is spent; the line's own `turned` says what the same spell can still do at somebody else.
   */
  turned?: { target: string; source: string };
  /**
   * A Counterspell unmade it as it was cast (docs/rulebook.md R148): it did nothing, what it took of the turn is
   * spent, and no spell slot is.
   */
  countered?: { by: string };
}

/** spells/spell-descriptions/slow: "there is a 25 percent chance the spell fails". A d100 of this or lower. */
export const SLOW_FAILS = 25;

/** What the screen sends to cast a spell. */
export interface CastRequest {
  personId: number;
  spell: string;
  /** The level of the spell slot to spend. 0 or left out: the lowest they have that is high enough. */
  slot?: number;
  /** Who it is cast at, for a spell the app rolls for. */
  targets?: number[];
  /**
   * In a fight on a map, for a spell with an area of its own (src/shared/rulebook-zone.ts): the point it is put on, or
   * goes toward, in squares and parts of one. Everyone in it is what it is cast at; `targets` then says whom of them it
   * is for, where its words let the caster choose. Left out, the app puts it where it catches whoever is named.
   */
  area?: { x: number; y: number };
  /** Cast as a Ritual: no spell slot (spells/casting-spells/spell-level/casting-without-slots). */
  ritual?: boolean;
  /** Cast without a spell slot, as a feature lets them so many times before a Long Rest (a Paladin's Divine Smite, a Ranger's Hunter's Mark). */
  free?: boolean;
  /** A Cleric's Divine Intervention casts it: any Cleric spell of level 5 or lower, on their sheet or not, for one Magic action (docs/rulebook.md R151). */
  divine?: boolean;
  /** Spend the slot and roll nothing. */
  plain?: boolean;
  /** Call Lightning: whether they are outdoors in a storm already. Left out, the app goes by what the story says (src/shared/rulebook-storm.ts). */
  storm?: boolean;
  /** The spell is already cast: roll what it does once more, and spend nothing. */
  again?: boolean;
  advantage?: boolean;
  disadvantage?: boolean;
  /** An Evoker's Overchannel: every damage die counts as its highest number, and from the second time before a Long Rest it hurts them. */
  overchannel?: boolean;
  /** A Goliath's Fire's Burn, Frost's Chill or Hill's Tumble goes with a spell attack of theirs that hits. */
  gift?: boolean;
  /** Cast for something counted in place of a spell slot, as a subclass of the world's own lets them. */
  points?: boolean;
  /** Its damage is of the other type a subclass of the world's own lets it be. */
  turned?: boolean;
  /** What the spell's words have its caster choose: a skill, a damage type, an ability. */
  choice?: string;
  /** A Sorcerer's Metamagic options for this casting, by id (src/shared/rulebook-metamagic.ts). */
  meta?: string[];
  /** Careful Spell: whom of those it is cast at it keeps safe. */
  careful?: number[];
  /** Heightened Spell: whose saving throw has Disadvantage. Left out with one target: theirs. */
  heightened?: number;
  /** Transmuted Spell: the damage type it becomes. */
  transmuted?: string;
  /** A Warlock's Gaze of Two Minds: cast from the space of whoever's senses they perceive through. */
  through?: boolean;
  /** Not a casting: they stop concentrating. */
  stop?: boolean;
  /** Not a casting: a spell of theirs that needs no Concentration ends now, for nothing (docs/rulebook.md R246). */
  dismiss?: string;
}

const usedOf = (r: { dice: number[]; mode: RollMode }): number => (r.mode === "advantage" ? Math.max(...r.dice) : r.mode === "disadvantage" ? Math.min(...r.dice) : (r.dice[0] ?? 0));
const twoOf = (r: { dice: number[]; mode: RollMode }): string => (r.dice.length === 2 ? ` (the ${r.mode === "advantage" ? "higher" : "lower"} of ${r.dice[0]} and ${r.dice[1]})` : "");
const netWords = (net: number): string => (net === 0 ? "" : net > 0 ? `, plus ${net}` : `, minus ${Math.abs(net)}`);
const list = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The first sentence of a casting's line: "Spell. Mara casts Fireball at Sam Calloway and Sarah." */
export function castHead(c: Pick<CastRoll, "from" | "who" | "spell" | "results" | "how" | "choice" | "moves" | "steered" | "fizzled" | "turned" | "countered" | "readied" | "released" | "glanced">): string {
  if (c.countered) return `Spell. ${c.who} begins to cast ${c.spell}, and ${c.countered.by}'s Counterspell unmakes it. Nothing comes of it.`;
  if (c.fizzled) return `Spell. ${c.who} makes the gestures of ${c.spell} too slowly, and fails to cast it.`;
  if (c.readied) return `Spell. ${c.who} casts ${c.spell}, ${c.readied}.`;
  if (c.turned) return `Spell. ${c.who} ${c.how === "again" ? `turns ${c.spell}, cast before, on` : `casts ${c.spell} at`} ${c.turned.target}, and ${c.turned.source} keeps it from them: nothing is done to ${c.turned.target}.`;
  // Someone several rays were thrown at is named once.
  // What flew back at its caster was cast at somebody else.
  const back = (c.glanced ?? []).filter((g) => g.back);
  const at = c.results.length > 0 ? ` at ${list([...new Set([...c.results.map((r) => r.target).filter((t) => back.length === 0 || t !== c.who), ...back.map((g) => g.target)])])}` : "";
  if (c.released) return `Spell. ${c.who} was ready for it, as ${c.released}, and lets go of ${c.spell}${at}.`;
  if (c.moves) return `Spell. ${c.who}'s ${c.spell}, cast before, is now on ${list([...new Set(c.results.map((r) => r.target))])}.`;
  // spells/spell-descriptions/moonbeam: "you can take a Magic action on later turns to move the Cylinder up to 60 feet."
  if (c.steered) return `Spell. ${c.who} moves ${c.spell}, cast before. ${c.steered}`;
  if (c.how === "again" && c.spell === EYEBITE && c.choice) return `Spell. ${c.who} turns their eyes${at.replace(" at ", " on ")}${choseWords(c.spell, c.choice)}: ${c.spell}, cast before.`;
  if (c.how === "again") return `Spell. ${c.who}'s ${c.spell}, cast before, works again${at}.`;
  // Command's word is spoken, not chosen for somebody.
  // Magic Weapon is on a weapon of whoever it is cast at, or of its caster's own.
  const chose = !c.choice ? "" : c.spell === "Command" && commandWord(c.choice) ? `, with the word ${c.choice}` : c.spell === "Magic Weapon" ? `, on their ${c.choice}` : choseWords(c.spell, c.choice) || `, for ${c.choice}`;
  return `Spell. ${c.who} casts ${c.spell}${c.from ? ` from ${c.from}'s space` : ""}${at}${chose}${c.how === "ritual" ? ", as a ritual" : ""}.`;
}

/** What became of a spell at whom it glanced off or flew back from, for the story. */
export const glancedSays = (c: Pick<CastRoll, "who" | "spell" | "glanced">): string =>
  (c.glanced ?? []).map((g) => (g.back ? `${c.spell} flies back from ${g.target}, at ${c.who}.` : `${c.spell} glances off ${g.target} and does nothing.`)).join(" ");

/** The roll one target met: the spell attack against their Armor Class, or their saving throw. Empty when neither was rolled. */
export function castRollLine(c: Pick<CastRoll, "who" | "spell">, r: CastResult): string {
  if (r.attack) {
    const a = r.attack;
    const used = usedOf(a);
    const net = a.bonus - a.penalty;
    const head = `Attack roll for ${c.who} against ${r.target}, with ${c.spell}: d20 rolled ${used}${twoOf(a)}${netWords(net)}, total ${used + net} against Armor Class ${a.ac}.`;
    if (a.image) return `${head} ${imageSays(r.target, a.image.left)}`;
    if (!a.hit) return `${head} ${used === 1 ? "A 1 on the die: it misses, whatever the total." : "It misses."}${r.damage.length > 0 ? " Even so, some of it reaches them: half the damage." : ""}`;
    if (used === 20) return `${head} A 20 on the die: a Critical Hit.`;
    return `${head} ${a.crit ? "It hits, and it is a Critical Hit." : "It hits."}`;
  }
  if (r.save) {
    const s = r.save;
    if (s.dice.length === 0) return `Saving throw for ${r.target}, ${ABILITY_NAME[s.ability]}, against ${c.spell}: ${s.success ? "succeeded" : "failed"} without a roll.`;
    const used = usedOf(s);
    const net = s.bonus - s.penalty;
    return `Saving throw for ${r.target}, ${ABILITY_NAME[s.ability]}, against ${c.spell}: d20 rolled ${used}${twoOf(s)}${netWords(net)}, total ${used + net} against ${s.dc}. ${s.success ? "Succeeded" : "Failed"}.`;
  }
  if (r.sure) {
    const many = `${r.sure.count === 1 ? "One" : r.sure.count} ${r.sure.one}${r.sure.count === 1 ? "" : "s"}`;
    if (r.sure.stopped) return `${many} of ${c.spell} ${r.sure.count === 1 ? "flies" : "fly"} at ${r.target}, and ${r.sure.stopped} lets ${r.sure.count === 1 ? "it" : "none of them"} through.`;
    return `${many} of ${c.spell} ${r.sure.count === 1 ? "strikes" : "strike"} ${r.target}. No roll is needed.`;
  }
  return "";
}

/** What a casting says about the caster's own Concentration. Nothing of the new spell when it hurt them so much that they lost it at once. */
export function castHolds(c: Pick<CastRoll, "personId" | "who" | "spell" | "concentration" | "dropped" | "results" | "over">): string {
  const dropped = c.dropped ? `${c.who} is no longer concentrating on ${c.dropped}. It ends.` : "";
  const lost = c.results.some((r) => r.held?.personId === c.personId && !r.held.kept);
  if (c.over) return [dropped, `${c.spell} takes no hold, and ends.`].filter((t) => t !== "").join(" ");
  return [dropped, c.concentration && !lost ? `${c.who} is concentrating on ${c.spell} now.` : ""].filter((t) => t !== "").join(" ");
}

/** What a casting cost, for the player's screen: "A level 3 spell slot." */
export function castCost(c: Pick<CastRoll, "how" | "slot" | "level" | "countered" | "released" | "quick" | "quickReaction" | "quickAction" | "quickLegend">): string {
  if (c.released) return "Cast before, when it was readied: nothing more is spent but the Reaction.";
  if (c.countered && c.how !== "cantrip" && c.how !== "day") return "The spell was countered: no spell slot is spent.";
  if (c.quick) return `${c.quick}, ${quickTakes({ ...(c.quickReaction ? { reaction: true as const } : {}), ...(c.quickAction ? { action: true as const } : {}), ...(c.quickLegend ? { legend: true as const } : {}) })}: no spell slot.`;
  switch (c.how) {
    case "cantrip":
      return "A cantrip: no spell slot.";
    case "slot":
      return `A level ${c.slot} spell slot${c.slot > c.level ? `, above the spell's own level ${c.level}` : ""}.`;
    case "pact":
      return `A level ${c.slot} Pact Magic slot${c.slot > c.level ? `, above the spell's own level ${c.level}` : ""}.`;
    case "will":
      return "Cast at will: no spell slot.";
    case "day":
      return "One of its castings for the day: no spell slot.";
    case "ritual":
      return "Cast as a Ritual: no spell slot.";
    case "again":
      return "Cast before: nothing more is spent.";
  }
}

// ---- slots, uses and Concentration through a story ---------------------------------------

/** What changes someone's spellcasting part way through a story, in the order it happened. */
export type SpellEvent =
  | {
      type: "cast";
      personId: number;
      spell: string;
      how: CastHow;
      slot: number;
      concentration: boolean;
      /** The slot was not spent. */
      recalled?: true;
      /** Whom the casting named. */
      on?: readonly number[];
      /** What was chosen with it. */
      choice?: string;
      /** Extended Spell was used on it: Advantage on saving throws to keep it. */
      extended?: true;
      /** Heightened Spell was used on it: whose saving throws against it have Disadvantage. */
      heightened?: number;
    }
  /** Their Concentration ended: a failed saving throw, falling, or letting it go. */
  | { type: "lost"; personId: number }
  /** What they hold is on one of those it was cast on no more. */
  | { type: "off"; personId: number; spell: string; from: number }
  /** A rest: a Long Rest brings back spell slots and the day's castings, a Short Rest only Pact Magic. */
  | { type: "rest"; personId: number; kind: "short" | "long"; /** In an elf's trance, which ends no Concentration. */ awake?: true }
  /**
   * A class feature spent spell slots of a level (`by` above 0) or gave some back (below 0): Arcane Recovery,
   * Font of Magic, Magical Cunning. Font of Magic can give more than the sheet has; they are gone with a Long Rest.
   */
  | { type: "slots"; personId: number; level: number; by: number; pact: boolean }
  /** A new scene: nobody is still concentrating. */
  | { type: "scene" };

/** How someone's spellcasting stands now. */
export interface CastingState {
  /** Spell slots spent, by level, 1 to 9. */
  spent: number[];
  /** Pact Magic slots spent. */
  pactSpent: number;
  /** Castings by the day already made, by the spell's name in small letters. */
  used: Record<string, number>;
  /** The spell they are concentrating on, or nothing. */
  holding: string;
}

export const FRESH_CASTING: CastingState = { spent: nine([]), pactSpent: 0, used: {}, holding: "" };

/** Reads one person's spellcasting back from everything that happened in the story. */
export function castingOf(events: readonly SpellEvent[], personId: number): CastingState {
  let s: CastingState = { ...FRESH_CASTING, spent: nine([]), used: {} };
  for (const e of events) {
    if (e.type === "scene") {
      if (s.holding) s = { ...s, holding: "" };
      continue;
    }
    if (e.personId !== personId) continue;
    if (e.type === "off") continue;
    if (e.type === "lost") s = { ...s, holding: "" };
    else if (e.type === "slots") {
      const spent = [...s.spent];
      if (e.pact) s = { ...s, pactSpent: Math.max(0, s.pactSpent + e.by) };
      else if (e.level >= 1 && e.level <= SLOT_LEVELS) {
        spent[e.level - 1] = (spent[e.level - 1] ?? 0) + e.by;
        s = { ...s, spent };
      }
    } else if (e.type === "rest") {
      // A Long Rest is slept through, and "During sleep, you have the Unconscious condition"
      // (rules-glossary/rules-definitions/long-rest), which ends Concentration.
      s = e.kind === "long" ? { spent: nine([]), pactSpent: 0, used: {}, holding: e.awake ? s.holding : "" } : { ...s, pactSpent: 0 };
    } else {
      const spent = [...s.spent];
      let { pactSpent } = s;
      const used = { ...s.used };
      if (e.how === "slot" && !e.recalled && e.slot >= 1 && e.slot <= SLOT_LEVELS) spent[e.slot - 1] = (spent[e.slot - 1] ?? 0) + 1;
      if (e.how === "pact") pactSpent += 1;
      if (e.how === "day") used[e.spell.toLowerCase()] = (used[e.spell.toLowerCase()] ?? 0) + 1;
      s = { spent, pactSpent, used, holding: e.concentration && e.how !== "again" ? e.spell : s.holding };
    }
  }
  return s;
}

/** A spell somebody is concentrating on, with whom its casting named and what was chosen with it. */
export interface HeldSpell {
  by: number;
  spell: string;
  on: readonly number[];
  choice: string;
  /** The level it was cast at. */
  slot: number;
  /** Extended Spell was used on its casting. */
  extended?: true;
}

/**
 * Every spell held with Concentration now, read back the way `castingOf` reads who holds what. `moves` are the spells
 * whose words let them be put on another creature without a new casting: rolled "again" at someone, they are on them.
 */
export function heldSpells(events: readonly SpellEvent[], moves: (spell: string) => boolean = () => false): HeldSpell[] {
  const held = new Map<number, HeldSpell>();
  for (const e of events) {
    if (e.type === "scene") held.clear();
    else if (e.type === "off") {
      const mine = held.get(e.personId);
      if (mine?.spell === e.spell) held.set(e.personId, { ...mine, on: mine.on.filter((x) => x !== e.from) });
    }
    else if (e.type === "lost" || (e.type === "rest" && e.kind === "long" && !e.awake)) held.delete(e.personId);
    else if (e.type === "cast") {
      if (e.concentration && e.how !== "again") held.set(e.personId, { by: e.personId, spell: e.spell, on: e.on ?? [], choice: e.choice ?? "", slot: e.slot, ...(e.extended ? { extended: true as const } : {}) });
      else if (e.how === "again" && (e.on?.length ?? 0) > 0 && moves(e.spell)) {
        const mine = held.get(e.personId);
        if (mine?.spell === e.spell) held.set(e.personId, { ...mine, on: e.on! });
      }
    }
  }
  return [...held.values()];
}

/** Spell slots still to spend, by level: `left` of `of`. Pact Magic's slots are a row of their own. */
export interface SlotLeft {
  level: number;
  left: number;
  of: number;
  pact: boolean;
}

export function slotsLeft(c: Pick<Casting, "slots" | "pact">, s: CastingState): SlotLeft[] {
  const out: SlotLeft[] = [];
  c.slots.forEach((of, i) => {
    // A slot a feature made (Font of Magic) counts even at a level the sheet has none of.
    const left = Math.max(0, of - (s.spent[i] ?? 0));
    if (of > 0 || left > 0) out.push({ level: i + 1, left, of, pact: false });
  });
  if (c.pact) out.push({ level: c.pact.level, left: Math.max(0, c.pact.count - s.pactSpent), of: c.pact.count, pact: true });
  return out;
}

/** The ability one spell on a sheet is cast with: of somebody with more than one class, that of the class it comes of. */
export const abilityFor = (sheet: { casting?: Casting; character?: { also?: readonly unknown[] } }, spell: string): Ability | undefined =>
  (sheet.character?.also ? sheet.casting?.spells.find((s) => s.name.trim().toLowerCase() === spell.toLowerCase())?.ability : undefined) ?? sheet.casting?.ability;

/**
 * Chooses the spell slot a casting spends: the level asked for, or the lowest
 * that is high enough and still to spend ("you expend a slot of that spell's
 * level or higher"). An ordinary slot goes before a Pact Magic slot of the
 * same level.
 */
export function pickSlot(c: Pick<Casting, "slots" | "pact">, s: CastingState, spellLevel: number, asked: number): { level: number; pact: boolean } | { problem: string } {
  const open = slotsLeft(c, s)
    .filter((x) => x.left > 0 && x.level >= spellLevel)
    .sort((a, b) => a.level - b.level || Number(a.pact) - Number(b.pact));
  if (asked > 0) {
    if (asked < spellLevel) return { problem: `A level ${spellLevel} spell needs a spell slot of level ${spellLevel} or higher.` };
    const found = open.find((x) => x.level === asked);
    return found ? { level: found.level, pact: found.pact } : { problem: `They have no level ${asked} spell slot left.` };
  }
  const first = open[0];
  return first ? { level: first.level, pact: first.pact } : { problem: `They have no spell slot of level ${spellLevel} or higher left.` };
}


// ---- for the screen ----------------------------------------------------------------------

/** One spell someone can cast, as the Cast panel shows it. */
export interface SpellView {
  name: string;
  level: number;
  /** "Level 3 Evocation. Action. 150 feet. Instantaneous." */
  meta: string;
  /** As the book writes it: "Action", "Bonus Action", "Reaction, which you take when ...", "10 minutes". */
  castingTime: string;
  /** Where it is in the rule book. */
  section: string;
  concentration: boolean;
  /** Call Lightning, where there is a sky over them: whether it is a storm they cast it in, by what the story says, or cast it in when they hold it already. */
  storm?: boolean;
  /** From this spell slot level up it needs no Concentration. 0 when it needs it at every level. */
  freeFrom: number;
  ritual: boolean;
  /** How it is paid for when not cast as a Ritual. */
  how: Exclude<CastHow, "ritual" | "pact" | "again">;
  /** Castings left today, for a spell cast by the day. */
  left: number;
  /** The level it is cast at, for a spell cast at will or by the day. */
  asLevel: number;
  /** The Bonus Action or Reaction of their stat block that casts it, how often that can be used, and how many are left (null: nothing is counted). */
  /** One of a hag's Coven Magic (docs/rulebook.md R277). */
  coven?: true;
  quick?: { name: string; left: number | null; often: string; reaction?: true; action?: true; legend?: true; on?: "self" | "other" };
  /** For a spell cast with a spell slot: castings without one that are left before a Long Rest. Left out when it has none at all. */
  free?: number;
  /** The feature one of those castings comes from, when a class feature counts it (src/shared/rulebook-free.ts). `shared`: it is one for several spells, so it is asked for and not taken by itself. `self`: it is on themselves alone, as often as they like, and asked for as well. */
  freeBy?: { feature: string; back: string; shared?: true; self?: true };
  /** They cast it on themselves and on nobody else: the feature that has it so. */
  onSelf?: string;
  /** What the app rolls for it; null when it only casts it. */
  effect: SpellEffect | null;
  /** The numbers of a spell that is not cast with the class's ability: one a species or a feat gives. Left out for the rest. */
  own?: { ability: Ability; dc: number; bonus: number; modifier: number };
  /** In a fight on a map: its range as the book writes it, and how far its area reaches from where it begins, in feet. */
  far?: { range: string; area: number };
  /** What the app keeps of it on people while a fight is on, in words. Left out for a spell it keeps nothing of. */
  keeps?: string;
  /** What the app ends with it on whoever it is cast on, in words: a condition (src/shared/rulebook-restore.ts), their dying (src/shared/rulebook-spare.ts), or their death (src/shared/rulebook-revive.ts). */
  ends?: string;
  /** It is cast at "a creature you can see": the app refuses it at somebody its caster cannot see (src/shared/rulebook-sight.ts). */
  sees?: true;
  /** The most creatures one casting is for at the spell's own level, where its words give a number. */
  most?: number;
  /** One more creature for each spell slot level above its own. */
  more?: boolean;
  /** It must be cast on somebody named: with nobody named it is not its caster's. */
  named?: boolean;
  /** It is cast at somebody who is dead, and the screens offer the dead for it (src/shared/rulebook-revive.ts). */
  dead?: true;
  /** It throws several darts, rays or beams, to share out among those it is cast at (src/shared/rulebook-shots.ts). */
  shots?: Shots;
  /**
   * What its words have the caster choose with the casting, and what there is to choose from. `none`: it can be cast
   * with nothing chosen, and these are the form's words for that; the app asks only when the choice is open (which
   * of several conditions a Lesser Restoration ends).
   */
  choice?: {
    what: string;
    options: string[];
    none?: string;
    /** For a form somebody takes: the Challenge Rating of each option, and the highest each person here can be given (docs/rulebook.md R289). */
    ratings?: string[];
    limits?: Record<number, number>;
    /** Each it is cast on can have one of their own (`CastRequest.choices`). */
    each?: true;
  };
  /** The app keeps it for as long as it is held, in a fight or out of one (src/shared/rulebook-held.ts). */
  held?: true;
  /** Held, and put on a new creature when the one it is on drops to 0 Hit Points: a Hex, a Hunter's Mark. */
  moves?: true;
  /** Held, it fills an area its caster moves on a later turn: cast again in a fight, it moves onto whoever is named (Moonbeam). */
  steers?: true;
  /** Held, it deals its damage again for a Bonus Action on each later turn, to whoever it is on (Heat Metal). */
  repeats?: true;
  /** It is cast already and lasts, and this is how it strikes again now (docs/rulebook.md R246). */
  going?: GoesOn;
  /** Another way a subclass of the world's own lets them cast it now, which the app takes by itself. `free`: it costs no spell slot. */
  way?: { free: boolean; says: string; /** What it takes of the turn. Left out: what the spell always does. */ costs?: Cost[]; /** It answers what has just hurt them, whoever's turn it is. */ answers?: true; /** Whom it can be cast at then, when it is for whoever hurt them. */ at?: number[] };
  /** What it can be cast for in place of a spell slot: how many, of what, and how many are left. */
  points?: { cost: number; name: string; left: number };
  /** For a caster with Metamagic: why an option of theirs cannot change this spell, by the option's id. An option not named here can. */
  unfit?: Record<string, string>;
  /** Why this one spell is not cast now, in words: in a Beast's form, one whose Material component has a price or is used up; or for want of a component. */
  barred?: string;
  /** What goes with it of their belongings, for a spell that asks for a thing with a price: "Diamond worth 300 GP, used up". */
  asks?: string;
  /** It is a Reaction that nothing has set off, which is why it is not cast now (src/shared/rulebook-reactions.ts). */
  reacts?: true;
  /** In a Wizard's spellbook and not prepared: Ritual Adept casts it as a Ritual, and no other way. */
  bookOnly?: true;
  /** Not on their sheet: Divine Intervention cast it. "roll": it still lasts, and is rolled again. "aim": a ward turned it, and it is cast at somebody else. */
  lent?: "roll" | "aim";
}

/** One person's spellcasting in play. */
export interface CastingView {
  personId: number;
  name: string;
  ability: Ability;
  level: number;
  modifier: number;
  dc: number;
  bonus: number;
  slots: SlotLeft[];
  /** The spell they are concentrating on, or nothing. */
  holding: string;
  /** Whom that spell is on, where the app keeps it: a Hex, a Hunter's Mark, Guidance and the like. */
  on?: number[];
  /** The spells of theirs that go on without Concentration, and that they can end for nothing. Left out when there are none. */
  ends?: string[];
  /** Shillelagh is on the Club or Quarterstaff they hold. */
  cudgel?: true;
  /** Divine Favor is on them: their hits with weapons deal 1d4 Radiant damage more. */
  favored?: true;
  spells: SpellView[];
  /** What Divine Intervention casts for them now, whether it is on their sheet or not. Left out for whoever has none left. */
  divine?: SpellView[];
  /** The type the damage of their spells can be instead, by a subclass of the world's own. */
  turns?: string;
  /** An Evoker who may Overchannel: how often they have since a Long Rest. Left out for everyone else. */
  overchannel?: number;
  /** A Sorcerer's Metamagic: their options and what they have to pay with. Left out for everyone else. */
  meta?: MetaView;
  /** Why they cast no new spell now, in words: a Rage, armour they lack training with, a Beast's form. What a spell cast before still does is rolled all the same. */
  barred?: string;
}
