// Playing by the rule book: what a character's species lets them choose, and
// what each choice gives (character-origins/character-species/species-descriptions).
//
// A Goliath has one giant's gift, a Dragonborn one dragon's breath, an Elf and
// a Gnome a lineage, a Tiefling a legacy, and a Human an Origin feat. What was
// chosen is kept on the sheet beside the class and the species, as `born`. What
// it gives is never written into the sheet's numbers: rulebook-played.ts puts it
// there each time a sheet is played, so a character made before the app knew it
// has it as soon as it is said. When a choice may change is in
// rulebook-born-swap.ts.
//
// This file holds the tables and reads the answers. It knows nothing of a sheet.

import type { Ability } from "./rulebook.ts";
import type { DamageType } from "./rulebook-full.ts";
import type { OwnFeatId } from "./rulebook-own-feat.ts";

// ---- the answers -------------------------------------------------------------------------

export type GiantGift = "cloud" | "fire" | "frost" | "hill" | "stone" | "storm";
export type Lineage = "drow" | "high" | "wood" | "forest" | "rock" | "abyssal" | "chthonic" | "infernal";
export type OriginFeat = "alert" | "magic-initiate" | "savage-attacker" | "skilled";
export type SpellListName = "cleric" | "druid" | "wizard";
export type MindAbility = "int" | "wis" | "cha";

/** What someone chose of what their species offers. Each is left out while it is not chosen. */
export interface Born {
  /** Goliath, Giant Ancestry. */
  gift?: GiantGift;
  /** Dragonborn, Draconic Ancestry. */
  ancestry?: string;
  /** An Elven or a Gnomish Lineage, or a Fiendish Legacy. */
  lineage?: Lineage;
  /** The ability their species' spells are cast with. */
  ability?: MindAbility;
  /** A Human or a Tiefling: "Medium or Small, chosen when you select this species". */
  size?: "medium" | "small";
  /** A High Elf's Wizard cantrip, in place of Prestidigitation. */
  cantrip?: string;
  /** A Human's Origin feat, from Versatile. */
  feat?: OriginFeat | OwnFeatId;
  /** Magic Initiate: whose list, its two cantrips and its level 1 spell. */
  list?: SpellListName;
  spells?: string[];
  spell?: string;
  /** Skilled: three skills or tools, by id. */
  trained?: string[];
  /** A feat of the world's own taken with a level: the skills they gain Expertise in, the spells and the damage types they choose, and the weapons whose mastery they use. */
  expert?: string[];
  learned?: string[];
  types?: string[];
  weapons?: string[];
}
const LISTS: readonly (keyof Born)[] = ["spells", "trained", "expert", "learned", "types", "weapons"];

// ---- the tables --------------------------------------------------------------------------

export interface Option {
  id: string;
  name: string;
  /** What it gives, in the app's own words. */
  does: string;
}

/** goliath, Giant Ancestry: used a number of times equal to the Proficiency Bonus, and back with a Long Rest. */
export const GIANT_GIFTS: readonly (Option & { id: GiantGift; giant: string })[] = [
  { id: "cloud", name: "Cloud's Jaunt", giant: "Cloud Giant", does: "A Bonus Action: teleport up to 30 feet to an empty space they can see." },
  { id: "fire", name: "Fire's Burn", giant: "Fire Giant", does: "When an attack of theirs hits and does damage: 1d10 Fire damage more." },
  { id: "frost", name: "Frost's Chill", giant: "Frost Giant", does: "When an attack of theirs hits and does damage: 1d6 Cold damage more, and 10 feet less Speed until their next turn." },
  { id: "hill", name: "Hill's Tumble", giant: "Hill Giant", does: "When an attack of theirs hits someone Large or smaller and does damage: the target is Prone." },
  { id: "stone", name: "Stone's Endurance", giant: "Stone Giant", does: "A Reaction when they are hurt: 1d12 plus their Constitution modifier less damage." },
  { id: "storm", name: "Storm's Thunder", giant: "Storm Giant", does: "A Reaction when someone within 60 feet hurts them: 1d8 Thunder damage to whoever did it." },
];
export const giftOf = (id: string | undefined): (typeof GIANT_GIFTS)[number] | undefined => GIANT_GIFTS.find((g) => g.id === id);
/** The gifts that go with a hit of their own, and are ticked beside the attack. */
export const HIT_GIFTS: readonly GiantGift[] = ["fire", "frost", "hill"];

/** One of them as it went with a hit, kept on the line of the attack or the spell. */
export interface GiftDone {
  personId: number;
  targetId: number;
  id: GiantGift;
  /** What the line says of it: "Hill's Tumble: Sarah is knocked to the ground." */
  says: string;
}

/** dragonborn, Draconic Ancestors: the kind of dragon and the damage type of their breath and their Resistance. */
export const DRAGONS: readonly { id: string; name: string; kind: DamageType }[] = [
  { id: "black", name: "Black", kind: "Acid" },
  { id: "blue", name: "Blue", kind: "Lightning" },
  { id: "brass", name: "Brass", kind: "Fire" },
  { id: "bronze", name: "Bronze", kind: "Lightning" },
  { id: "copper", name: "Copper", kind: "Acid" },
  { id: "gold", name: "Gold", kind: "Fire" },
  { id: "green", name: "Green", kind: "Poison" },
  { id: "red", name: "Red", kind: "Fire" },
  { id: "silver", name: "Silver", kind: "Cold" },
  { id: "white", name: "White", kind: "Cold" },
];
export const dragonOf = (id: string | undefined): (typeof DRAGONS)[number] | undefined => DRAGONS.find((d) => d.id === id);

/** One spell a lineage gives: from which character level, and how often without a spell slot before a Long Rest. */
interface Given {
  spell: string;
  from: number;
  /** 0 for a cantrip. "pb": as often as their Proficiency Bonus. */
  free: number | "pb";
}
const once = (spell: string, from: number): Given => ({ spell, from, free: 1 });
const cantrip = (spell: string): Given => ({ spell, from: 1, free: 0 });

export interface LineageEntry extends Option {
  id: Lineage;
  kin: "elf" | "gnome" | "tiefling";
  gives: readonly Given[];
  resist?: DamageType;
}

/** elf, Elven Lineages; gnome, Gnomish Lineage; tiefling, Fiendish Legacies. */
export const LINEAGES: readonly LineageEntry[] = [
  { id: "drow", kin: "elf", name: "Drow", does: "Darkvision out to 120 feet, and Dancing Lights. Faerie Fire from level 3, Darkness from level 5.", gives: [cantrip("Dancing Lights"), once("Faerie Fire", 3), once("Darkness", 5)] },
  { id: "high", kin: "elf", name: "High Elf", does: "Prestidigitation, or another Wizard cantrip after a Long Rest. Detect Magic from level 3, Misty Step from level 5.", gives: [cantrip("Prestidigitation"), once("Detect Magic", 3), once("Misty Step", 5)] },
  { id: "wood", kin: "elf", name: "Wood Elf", does: "A Speed of 35 feet, and Druidcraft. Longstrider from level 3, Pass without Trace from level 5.", gives: [cantrip("Druidcraft"), once("Longstrider", 3), once("Pass without Trace", 5)] },
  { id: "forest", kin: "gnome", name: "Forest Gnome", does: "Minor Illusion, and Speak with Animals as often as their Proficiency Bonus without a spell slot.", gives: [cantrip("Minor Illusion"), { spell: "Speak with Animals", from: 1, free: "pb" }] },
  { id: "rock", kin: "gnome", name: "Rock Gnome", does: "Mending and Prestidigitation, and small clockwork devices made with ten minutes and Prestidigitation.", gives: [cantrip("Mending"), cantrip("Prestidigitation")] },
  { id: "abyssal", kin: "tiefling", name: "Abyssal", does: "Resistance to Poison damage, and Poison Spray. Ray of Sickness from level 3, Hold Person from level 5.", resist: "Poison", gives: [cantrip("Poison Spray"), once("Ray of Sickness", 3), once("Hold Person", 5)] },
  { id: "chthonic", kin: "tiefling", name: "Chthonic", does: "Resistance to Necrotic damage, and Chill Touch. False Life from level 3, Ray of Enfeeblement from level 5.", resist: "Necrotic", gives: [cantrip("Chill Touch"), once("False Life", 3), once("Ray of Enfeeblement", 5)] },
  { id: "infernal", kin: "tiefling", name: "Infernal", does: "Resistance to Fire damage, and Fire Bolt. Hellish Rebuke from level 3, Darkness from level 5.", resist: "Fire", gives: [cantrip("Fire Bolt"), once("Hellish Rebuke", 3), once("Darkness", 5)] },
];

/** The lineage someone chose, when it is one of their own species: one kept from another species counts for nothing. */
export const lineageOf = (kin: string | undefined, born: Born | undefined): LineageEntry | undefined => LINEAGES.find((l) => l.kin === kin && l.id === born?.lineage);

/** feats/origin-feats: the four the rule book prints. */
export const ORIGIN_FEATS: readonly (Option & { id: OriginFeat })[] = [
  { id: "alert", name: "Alert", does: "Their Proficiency Bonus is added to Initiative." },
  { id: "magic-initiate", name: "Magic Initiate", does: "Two cantrips and a level 1 spell from the Cleric, the Druid or the Wizard list." },
  { id: "savage-attacker", name: "Savage Attacker", does: "Once a turn, a weapon's damage dice are rolled twice and the better roll counts." },
  { id: "skilled", name: "Skilled", does: "Proficiency in three more skills or tools." },
];
export const MIND: readonly MindAbility[] = ["int", "wis", "cha"];
export const SPELL_LISTS: readonly SpellListName[] = ["cleric", "druid", "wizard"];
export const TRAINED_MOST = 3;
/** As many as the highest Proficiency Bonus. */
const LEARNED_MOST = 6;
export const INITIATE_CANTRIPS = 2;

/** The species that offer a choice at all. */
export const BORN_KIN: readonly string[] = ["dragonborn", "elf", "gnome", "goliath", "human", "tiefling"];

// ---- the spells they are born with -------------------------------------------------------

export interface BornSpell {
  /** Its name in the rule book. */
  name: string;
  /** How often it is cast without a spell slot before a Long Rest. 0 for a cantrip. */
  free: number;
}

/** The spells of Magic Initiate: two cantrips, and one of level 1 cast once before each Long Rest without a spell slot. */
export function featSpells(born: Born): BornSpell[] {
  if (born.feat !== "magic-initiate") return [];
  return [...(born.spells ?? []).slice(0, INITIATE_CANTRIPS).map((name) => ({ name, free: 0 })), ...(born.spell ? [{ name: born.spell, free: 1 }] : [])];
}

/** The spells a species gives at a character level, in the order the book has them. A Human's come from Magic Initiate. */
export function bornSpells(kin: string | undefined, born: Born | undefined, level: number, proficiency: number): BornSpell[] {
  const out: BornSpell[] = [];
  const add = (name: string | undefined, free: number): void => {
    if (name && !out.some((s) => s.name.toLowerCase() === name.toLowerCase())) out.push({ name, free });
  };
  // tiefling, Otherworldly Presence: "You know the Thaumaturgy cantrip."
  if (kin === "tiefling") add("Thaumaturgy", 0);
  const line = lineageOf(kin, born);
  for (const g of line?.gives ?? []) {
    if (level < g.from) continue;
    add(line?.id === "high" && g.from === 1 ? (born?.cantrip ?? g.spell) : g.spell, g.free === "pb" ? proficiency : g.free);
  }
  if (kin === "human" && born) for (const s of featSpells(born)) add(s.name, s.free);
  return out;
}

/** The damage a species shrugs half of off: a Dwarf's, a Dragonborn's by their dragon, a Tiefling's by their legacy. */
export function bornResists(kin: string | undefined, born: Born | undefined): DamageType[] {
  if (kin === "dwarf") return ["Poison"];
  const kind = kin === "dragonborn" ? dragonOf(born?.ancestry)?.kind : lineageOf(kin, born)?.resist;
  return kind ? [kind] : [];
}

/** The size they are, when the book leaves it to them or gives one that is not Medium. Nothing when it was not chosen. */
export function bornSize(kin: string | undefined, born: Born | undefined): "medium" | "small" | undefined {
  if (kin === "gnome" || kin === "halfling") return "small";
  if (kin === "human" || kin === "tiefling") return born?.size;
  return kin ? "medium" : undefined;
}

/** "You have Darkvision with a range of 60 feet": how far each species sees in the dark. A Drow sees farther. */
const DARKVISION: Readonly<Record<string, number>> = { dragonborn: 60, dwarf: 120, elf: 60, gnome: 60, orc: 120, tiefling: 60 };
export const darkvision = (kin: string | undefined, born: Born | undefined): number => (lineageOf(kin, born)?.id === "drow" ? 120 : (DARKVISION[kin ?? ""] ?? 0));

/** What they come from, by what was chosen: "of the Drow", "a Fire Giant's blood". Nothing when it was not chosen. */
export function bloodOf(kin: string | undefined, born: Born | undefined): string {
  const line = lineageOf(kin, born);
  if (line) return kin === "tiefling" ? `${line.name} legacy` : `${line.name} lineage`;
  if (kin === "goliath") return born?.gift ? `${giftOf(born.gift)!.giant} blood` : "";
  if (kin === "dragonborn") return born?.ancestry ? `${dragonOf(born.ancestry)!.name} Dragon blood` : "";
  return "";
}

/** What of a species no roll and no number can hold, for the narrator to keep: said in plain words. */
export function senses(kin: string | undefined, born: Born | undefined): string[] {
  const out: string[] = [];
  const far = darkvision(kin, born);
  if (far > 0) out.push(`Sees in the dark, as far as ${far} feet.`);
  if (kin === "elf") out.push("Never sleeps: four hours of a waking trance are a whole night's rest.");
  if (kin === "halfling") out.push("Can slip through the space of anyone bigger, and hide behind them.");
  if (bornSize(kin, born) === "small") out.push("Small: about half a grown person's height.");
  return out;
}

// ---- reading what came in ------------------------------------------------------------------

const among = <T extends string>(raw: unknown, of: readonly T[]): T | undefined => of.find((x) => x === raw);
const word = (raw: unknown): string | undefined => {
  const t = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  return t !== "" && t.length <= 80 ? t : undefined;
};
const wordList = (raw: unknown, most: number): string[] | undefined => {
  const all = [...new Set((Array.isArray(raw) ? raw : []).map(word).filter((x): x is string => x !== undefined))].slice(0, most);
  return all.length > 0 ? all : undefined;
};

const OWN = /^own-feat:[a-z0-9][a-z0-9-]{0,47}$/;
/** Reads what a sheet says was chosen. Anything the book does not offer is dropped. Nothing chosen gives nothing. */
export function readBorn(raw: unknown): Born | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const all: Born = {
    gift: among(r.gift, GIANT_GIFTS.map((g) => g.id)),
    ancestry: among(r.ancestry, DRAGONS.map((d) => d.id)),
    lineage: among(r.lineage, LINEAGES.map((l) => l.id)),
    ability: among(r.ability, MIND),
    size: among(r.size, ["medium", "small"] as const),
    cantrip: word(r.cantrip),
    // One of the world's own is kept by its name: only the world can say whether it has it.
    feat: typeof r.feat === "string" && OWN.test(r.feat) ? (r.feat as OwnFeatId) : among(r.feat, ORIGIN_FEATS.map((f) => f.id)),
    list: among(r.list, SPELL_LISTS),
    spells: wordList(r.spells, INITIATE_CANTRIPS),
    spell: word(r.spell),
    trained: wordList(r.trained, TRAINED_MOST),
    expert: wordList(r.expert, TRAINED_MOST),
    learned: wordList(r.learned, LEARNED_MOST),
    types: wordList(r.types, TRAINED_MOST),
    weapons: wordList(r.weapons, TRAINED_MOST),
  };
  const kept = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined)) as Born;
  return Object.keys(kept).length > 0 ? kept : undefined;
}

// ---- the questions -------------------------------------------------------------------------

/** An Origin feat of the world's own, as far as its questions go. */
export interface OwnOrigin extends Option {
  id: OwnFeatId;
  choice?: { count: number; label: string; among: { id: string; name: string }[] } | undefined;
}

export interface BornAsk {
  id: keyof Born;
  label: string;
  hint?: string;
  /** How many are chosen: 1 is a list to pick from, more are boxes to tick. */
  count: number;
  options: Option[];
  /** A choice that has an answer without being asked: the book's own, or the best one. */
  settled?: boolean;
}

/** What the questions about spells and skills need from outside: the rule book's spells, and what they have already. */
export interface BornBook {
  spells: readonly { name: string; level: number; classes: readonly string[]; school?: string; ritual?: boolean }[];
  /** Every skill and tool, and those the sheet has without this choice. */
  trades: readonly { id: string; name: string }[];
  has: readonly string[];
  /** The skills they have Expertise in without this choice. */
  expert?: readonly string[];
  /** The Origin feat of their background, which is not taken twice unless the book says it can be. */
  background?: string | null;
  /** The feats and the spell lists other feats of theirs have taken (rulebook-feats.ts). */
  taken?: { feats: readonly string[]; lists: readonly SpellListName[] };
  /** The Origin feats the world has of its own, and what each has someone choose. */
  own?: readonly OwnOrigin[];
}

const ABILITY_WORD: Record<MindAbility & Ability, string> = { int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

/** backgrounds/background-descriptions: Criminal gives Alert, Soldier gives Savage Attacker. Magic Initiate and Skilled can be taken more than once. */
export const FEAT_OF_BACKGROUND: Readonly<Record<string, OriginFeat>> = { "background:criminal": "alert", "background:soldier": "savage-attacker" };
/** Acolyte and Sage give Magic Initiate: "You can take this feat more than once, but you must choose a different spell list each time." */
export const LIST_OF_BACKGROUND: Readonly<Record<string, SpellListName>> = { "background:acolyte": "cleric", "background:sage": "wizard" };

const askAbility = (): BornAsk => ({ id: "ability", label: "The ability these spells are cast with", hint: "Until one is chosen, the highest of the three counts.", count: 1, settled: true, options: MIND.map((a) => ({ id: a, name: ABILITY_WORD[a], does: "" })) });
const spellsOf = (book: Pick<BornBook, "spells">, list: string, level: number): Option[] =>
  book.spells
    .filter((s) => s.level === level && s.classes.some((c) => c.toLowerCase() === list))
    .map((s) => ({ id: s.name, name: s.name, does: s.school ?? "" }))
    .sort((x, y) => x.name.localeCompare(y.name));

/** What is asked of an Origin feat of someone's choice, a Human's or another's: which one, and then what that one asks. */
export function featAsks(b: Born, book: Omit<BornBook, "background">): BornAsk[] {
  const out: BornAsk[] = [{ id: "feat", label: "An Origin feat", hint: "The rule book recommends Skilled.", count: 1, options: [...ORIGIN_FEATS, ...(book.own ?? [])].filter((f) => !book.taken?.feats.includes(f.id)).map(({ id, name, does }) => ({ id, name, does })) }];
  const choice = book.own?.find((f) => f.id === b.feat)?.choice;
  if (choice) out.push({ id: "trained", label: choice.label, count: choice.count, options: choice.among.filter((t) => !book.has.includes(t.id)).map((t) => ({ ...t, does: "" })) });
  if (b.feat === "skilled") out.push({ id: "trained", label: "Three skills or tools", count: TRAINED_MOST, options: book.trades.filter((t) => !book.has.includes(t.id)).map((t) => ({ ...t, does: "" })) });
  if (b.feat === "magic-initiate") {
    out.push({ id: "list", label: "Whose spells", count: 1, options: SPELL_LISTS.filter((l) => !book.taken?.lists.includes(l)).map((l) => ({ id: l, name: `The ${l[0]!.toUpperCase()}${l.slice(1)} list`, does: "" })) });
    if (b.list) {
      out.push({ id: "spells", label: "Two cantrips", count: INITIATE_CANTRIPS, options: spellsOf(book, b.list, 0) });
      out.push({ id: "spell", label: "A level 1 spell", hint: "Always prepared, and cast once before each Long Rest without a spell slot.", count: 1, options: spellsOf(book, b.list, 1) });
      out.push(askAbility());
    }
  }
  return out;
}

/** What is asked of someone of a species, with the answers so far: one answer can open the next question. */
export function bornAsks(kin: string | undefined, born: Born | undefined, book: BornBook): BornAsk[] {
  const out: BornAsk[] = [];
  const b = born ?? {};
  if (kin === "human" || kin === "tiefling") out.push({ id: "size", label: "Size", count: 1, options: [{ id: "medium", name: "Medium", does: "" }, { id: "small", name: "Small", does: "" }] });
  if (kin === "goliath") out.push({ id: "gift", label: "Giant Ancestry", hint: "One gift, used as often as their Proficiency Bonus. All of it comes back with a Long Rest.", count: 1, options: GIANT_GIFTS.map(({ id, name, giant, does }) => ({ id, name: `${name} (${giant})`, does })) });
  if (kin === "dragonborn") out.push({ id: "ancestry", label: "Draconic Ancestry", hint: "The dragon gives the damage type of their Breath Weapon and of their Resistance.", count: 1, options: DRAGONS.map((d) => ({ id: d.id, name: `${d.name}: ${d.kind}`, does: `Breath Weapon and Resistance: ${d.kind}.` })) });
  if (kin === "elf" || kin === "gnome" || kin === "tiefling") {
    out.push({ id: "lineage", label: kin === "tiefling" ? "Fiendish Legacy" : kin === "elf" ? "Elven Lineage" : "Gnomish Lineage", count: 1, options: LINEAGES.filter((l) => l.kin === kin).map(({ id, name, does }) => ({ id, name, does })) });
    if (lineageOf(kin, b)) out.push(askAbility());
    if (lineageOf(kin, b)?.id === "high") out.push({ id: "cantrip", label: "Their Wizard cantrip", hint: "Prestidigitation, until another is chosen.", count: 1, settled: true, options: spellsOf(book, "wizard", 0) });
  }
  if (kin === "human") {
    const own = FEAT_OF_BACKGROUND[book.background ?? ""];
    const list = LIST_OF_BACKGROUND[book.background ?? ""];
    out.push(...featAsks(b, { ...book, taken: { feats: [...(own ? [own] : []), ...(book.taken?.feats ?? [])], lists: [...(list ? [list] : []), ...(book.taken?.lists ?? [])] } }));
  }
  return out;
}

const answersOf = (born: Born | undefined, id: keyof Born): string[] => {
  const v = born?.[id];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};

/** The answers with one of them changed. A list of spells that is another's takes the spells chosen from the old one away. */
export function bornWith(born: Born | undefined, ask: Pick<BornAsk, "id" | "count">, picked: readonly string[]): Born | undefined {
  const next: Record<string, unknown> = { ...born };
  if (picked.length === 0) delete next[ask.id];
  else next[ask.id] = ask.count > 1 || LISTS.includes(ask.id) ? [...picked] : picked[0];
  if (ask.id === "list" || ask.id === "feat") {
    delete next.spells;
    delete next.spell;
  }
  if (ask.id === "feat") {
    delete next.list;
    delete next.trained;
  }
  return readBorn(next);
}

export const bornAnswer = answersOf;

/** The questions that still wait for an answer, by their label. */
export function bornOpen(asks: readonly BornAsk[], born: Born | undefined): string[] {
  return asks.filter((a) => !a.settled && answersOf(born, a.id).length < Math.min(a.count, a.options.length)).map((a) => a.label);
}

/** The one choice a species' powers wait for, in the words the play screen says it with. Nothing when it is made or there is none. */
export function bornMissing(kin: string | undefined, born: Born | undefined): string {
  if (kin === "goliath" && !born?.gift) return "Giant Ancestry";
  if (kin === "dragonborn" && !born?.ancestry) return "Draconic Ancestry";
  if (kin === "elf" && !lineageOf(kin, born)) return "Elven Lineage";
  if (kin === "gnome" && !lineageOf(kin, born)) return "Gnomish Lineage";
  if (kin === "tiefling" && !lineageOf(kin, born)) return "Fiendish Legacy";
  if (kin === "human" && !born?.feat) return "Origin feat";
  return "";
}
