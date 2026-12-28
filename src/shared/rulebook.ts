// The shapes of the rule book: the whole SRD 5.2.1 as sections of blocks, and
// the same text again as typed records (spells, creatures, magic items ...).
// The files are in rulebooks/srd-5.2.1 and were made by tools/srd.
//
// Text inside a block is Markdown as far as **bold** and *italic* go.

import type { OwnBackground } from "./rulebook-background.ts";

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export interface RuleParagraph {
  type: "p";
  text: string;
  page: number;
}

export interface RuleList {
  type: "list";
  ordered: boolean;
  items: string[];
  /** The first number of a numbered list, when it is not 1. */
  start?: number;
  page: number;
}

/** Labelled lines, such as a spell's "Casting Time", "Range", "Components" and "Duration". */
export interface RuleProps {
  type: "props";
  items: { label: string; value: string }[];
  page: number;
}

export interface RuleTable {
  type: "table";
  /** Empty when the book prints the table without a name. */
  title: string;
  /** Empty when the table has no header row. */
  columns: string[];
  rows: string[][];
  /** A header printed across several columns, such as "Spell Slots per Spell Level". Columns count from 0. */
  spanning?: { text: string; from: number; to: number }[];
  notes?: string[];
  page: number;
}

/** A boxed aside, such as "Heroic Inspiration". */
export interface RuleSidebar {
  type: "sidebar";
  title: string;
  blocks: RuleBlock[];
  page: number;
}

export interface AbilityScore {
  score: number;
  mod: number;
  save: number;
}

export interface RuleStatBlock {
  type: "statblock";
  name: string;
  /** Size, kind and alignment as printed: "Large Aberration, Lawful Evil". */
  meta: string;
  /** "AC", "HP", "Speed" and the rest, in the order printed. */
  fields: { label: string; value: string }[];
  abilities: Record<Ability, AbilityScore>;
  /** "Traits", "Actions", "Bonus Actions", "Reactions", "Legendary Actions". */
  sections: { title: string; intro?: string; entries: { name: string; text: string }[] }[];
  page: number;
}

export type RuleBlock = RuleParagraph | RuleList | RuleProps | RuleTable | RuleSidebar | RuleStatBlock;

/** One heading of the book and the text under it, up to the next heading of any level. */
export interface RuleSection {
  /** Its place in the book as a path: "spells/spell-descriptions/fireball". */
  id: string;
  title: string;
  /** 1 for a chapter, down to 4. */
  level: number;
  page: number;
  parent: string | null;
  /** The title of the chapter it is in. */
  chapter: string;
  blocks: RuleBlock[];
}

export type RuleKind =
  | "spell"
  | "creature"
  | "magic-item"
  | "feat"
  | "species"
  | "background"
  | "class"
  | "rule"
  | "weapon"
  | "armor";

interface EntryBase {
  /** "spell:fireball", "creature:aboleth" and so on. */
  id: string;
  kind: RuleKind;
  name: string;
  /** The section that holds its text. */
  section: string;
  page: number;
}

export interface SpellEntry extends EntryBase {
  kind: "spell";
  /** 0 for a cantrip. */
  level: number;
  school: string;
  classes: string[];
  castingTime: string;
  ritual: boolean;
  range: string;
  components: { verbal: boolean; somatic: boolean; material: boolean; materials?: string; text: string };
  duration: string;
  concentration: boolean;
  /** "Using a Higher-Level Spell Slot" or "Cantrip Upgrade", when the spell has one. */
  scaling?: string;
}

export interface CreatureEntry extends EntryBase {
  kind: "creature";
  /** False for the few stat blocks printed with a spell or a magic item. */
  bestiary: boolean;
  /** The heading it is printed under: "Black Dragons" for an Adult Black Dragon. */
  group: string;
  sizes: string[];
  type: string;
  alignment: string;
  line: string;
  abilities: Record<Ability, AbilityScore>;
  challenge: { text: string; rating?: string; value?: number; xp?: number; xpInLair?: number; proficiencyBonus?: number };
  /** Every labelled line of the stat block, by its label. */
  fields: Record<string, string>;
  parts: string[];
  armorClass?: number;
  hitPoints?: { average: number; dice?: string };
  initiative?: { bonus: number; score: number };
}

export interface MagicItemEntry extends EntryBase {
  kind: "magic-item";
  category: string;
  categoryDetail?: string;
  rarity: string;
  attunement: boolean;
  attunementBy?: string;
  line: string;
}

export interface FeatEntry extends EntryBase {
  kind: "feat";
  category: string;
  prerequisite?: string;
  repeatable: boolean;
}

export interface SpeciesEntry extends EntryBase {
  kind: "species";
  creatureType: string;
  size: string;
  speed: string;
  traits: string[];
  /**
   * Only on a species a world made for itself (src/shared/rulebook-levels.ts):
   * the id of the book's species whose traits it plays by, or null for none.
   * One of the book's own species has no such line.
   */
  like?: string | null;
  /** The name of that species of the book, for a sentence. */
  likeName?: string;
  /** A world's own species: its traits in the world's own words, which no rule of the app plays. */
  ownTraits?: string[];
}

export interface BackgroundEntry extends EntryBase {
  kind: "background";
  abilityScores: string[];
  feat: string;
  skillProficiencies: string;
  toolProficiency: string;
  equipment: string;
  /** What someone of it was, for one of the world's own. */
  about?: string;
  /** What its feat gives, in a few sentences, for one of the world's own. */
  featWords?: string;
  /** One of the world's own (rulebook-background.ts), in the shape of the book's. */
  own?: OwnBackground;
}

export interface ClassFeature {
  level: number;
  name: string;
  section: string;
}

export interface ClassEntry extends EntryBase {
  kind: "class";
  coreTraits: Record<string, string>;
  features: ClassFeature[];
  subclasses: { id: string; name: string; section: string; page: number; features: ClassFeature[] }[];
}

/** A term of the rules glossary. Conditions, actions, areas of effect, attitudes and hazards carry a tag. */
export interface RuleTermEntry extends EntryBase {
  kind: "rule";
  tag?: string;
  seeAlso?: string;
}

export interface WeaponEntry extends EntryBase {
  kind: "weapon";
  category: string;
  damage: string;
  properties: string[];
  mastery: string;
  weight: string;
  cost: string;
}

export interface ArmorEntry extends EntryBase {
  kind: "armor";
  category: string;
  armorClass: string;
  strength: string | null;
  stealthDisadvantage: boolean;
  weight: string;
  cost: string;
}

export type RuleEntry =
  | SpellEntry
  | CreatureEntry
  | MagicItemEntry
  | FeatEntry
  | SpeciesEntry
  | BackgroundEntry
  | ClassEntry
  | RuleTermEntry
  | WeaponEntry
  | ArmorEntry;

/** What the rule book is, where it came from, and the credit its licence asks for. */
export interface RulebookInfo {
  name: string;
  short: string;
  publisher: string;
  licence: string;
  licenceUrl: string;
  sourceUrl: string;
  /** The credit line, word for word as the licence page of the book asks for it. */
  attribution: string;
  counts: Record<string, number>;
  /** The chapters and the headings one level down, for finding the way. */
  chapters: RuleOutline[];
}

export interface RuleOutline {
  id: string;
  title: string;
  level: number;
  page: number;
  children: RuleOutline[];
}

/** One section as it is handed out: with the way to it and what is under it. */
export interface RuleSectionView {
  section: RuleSection;
  /** From the chapter down to the section itself. */
  path: { id: string; title: string }[];
  /** Everything under it, in the order of the book. */
  below: RuleSection[];
}

export interface RuleEntryView {
  entry: RuleEntry;
  at: RuleSectionView;
  /** A creature's own stat block, picked out of the section that holds it. */
  statBlock?: RuleStatBlock;
}

export interface RuleHit {
  /** An entry's id, or a section's when `kind` is "section". */
  id: string;
  kind: RuleKind | "section";
  name: string;
  section: string;
  chapter: string;
  page: number;
  /** A few words from the text, around what was looked for. */
  snippet: string;
}
