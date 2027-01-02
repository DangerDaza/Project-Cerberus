// Making a character step by step, the way the rule book does
// (character-creation/create-your-character). Shared by the server and the
// screen. Nothing here touches a world, and no AI is asked anything.
//
// A sheet started from a class (src/shared/rulebook-character.ts) fills in
// what the book gives for certain and hands every choice back as a sentence.
// This makes those choices by picking: where the scores go and what raises
// them, which skills, where Expertise goes, which tools, the class's and the
// background's starting equipment (turned into Armor Class and attacks), and
// which spells. What comes out is the same kind of sheet, with fewer
// sentences left. A choice not made stays a sentence, as before.
//
// What the book prints as text (a class's "Starting Equipment", its "Weapon
// Proficiencies") is read from that text. What it prints only in a table
// (cantrips and prepared spells by level, the cost of a score) is written
// out below, and the unit tests hold each against the book's table.

import type { Ability, ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "./rulebook.ts";
import { attackFromWeapon, pactAttack, type Attack } from "./rulebook-attack.ts";
import {
  CLASS_EXTRAS,
  LEVEL_MAX,
  LEVEL_MIN,
  SPECIES_SKILLS,
  STANDARD_ARRAY,
  STANDARD_ARRAY_BY_CLASS,
  UNARMED_STRIKE,
  classKey,
  speciesKey,
  martialArtsDie,
  proficiencyAtLevel,
  readSkillChoice,
  readSkills,
  readToolGift,
  sheetFromClass,
  type Made,
  type StartedSheet,
} from "./rulebook-character.ts";
import { ABILITIES, ABILITY_NAME, SKILLS, TOOLS, abilityFrom, abilityModifier, skillOf, type SkillId, type ToolId } from "./rulebook-play.ts";
import { slotsFor, type SheetSpell } from "./rulebook-spells.ts";
import { SUBCLASS_LEVEL, classKeyOf, subclassOf } from "./rulebook-classes.ts";
import type { OwnSubclass } from "./rulebook-subclass.ts";
import { BOOK_CLASS, bookNames, bookOpen, bookProblem, inBook, savantOf } from "./rulebook-spellbook.ts";
import type { OwnFeat } from "./rulebook-own-feat.ts";
import type { ClassKey } from "./rulebook-classkeys.ts";
import { BOON_LEVEL, IMPROVE, featEntry, featFeatures, featOptions, featWhy, raiseWhy, styleFrom, type FeatHolder, type TakenFeat, type TakenFeats } from "./rulebook-featlist.ts";
import { MASTERY_WORDS, SECRET_LISTS, alwaysPrepared, classPicks, giftsOf, keptPicks, pickState, type AlwaysSpell, type ClassPick, type Gifts, type PickOption, type Picks } from "./rulebook-picks.ts";

// ---- a Monk's Martial Arts --------------------------------------------------------------

/**
 * classes/monk/monk-class-features/level-1-martial-arts. Monk weapons are
 * "Simple Melee weapons" and "Martial Melee weapons that have the Light
 * property". With them and the Unarmed Strike, "You can use your Dexterity
 * modifier instead of your Strength modifier for the attack and damage
 * rolls", and "You can roll 1d6 in place of the normal damage", a die that
 * grows with the Monk's level. All of it only "while you are unarmed or
 * wielding only Monk weapons and you aren't wearing armor or wielding a
 * Shield", which the attack's own words repeat.
 */
export function isMonkWeapon(w: Pick<WeaponEntry, "category" | "properties">): boolean {
  if (!/melee/i.test(w.category)) return false;
  return /simple/i.test(w.category) || w.properties.some((p) => /^Light\b/i.test(p));
}

const MARTIAL_ARTS_WORDS = "Martial Arts, while they wear no armour and carry no Shield";

function asMonkWeapon(attack: Attack, w: WeaponEntry, { scores, proficiency }: { scores: Scores; proficiency: number }, level: number): Attack {
  if (!isMonkWeapon(w)) return attack;
  const best = Math.max(abilityModifier(scores.str), abilityModifier(scores.dex));
  const die = martialArtsDie(level);
  return {
    ...attack,
    bonus: best + proficiency,
    damage: attack.damage.map((part) => ({ ...part, plus: best, sides: part.count === 1 ? Math.max(part.sides, die) : part.sides })),
    rider: [attack.rider, `A Monk weapon: the better of Strength and Dexterity, and a d${die} where that is more (${MARTIAL_ARTS_WORDS}).`].filter(Boolean).join(" "),
  };
}

function unarmedStrike({ scores, proficiency }: { scores: Scores; proficiency: number }, level: number): Attack {
  const best = Math.max(abilityModifier(scores.str), abilityModifier(scores.dex));
  const die = martialArtsDie(level);
  return {
    name: UNARMED_STRIKE,
    reach: "melee",
    span: "reach 5 ft.",
    bonus: best + proficiency,
    damage: [{ count: 1, sides: die, plus: best, kind: "Bludgeoning" }],
    rider: `A d${die} and the better of Strength and Dexterity: ${MARTIAL_ARTS_WORDS}.`,
  };
}

// ---- step 3: the scores ---------------------------------------------------------------

/** The book's three ways to get six scores (step-3-ability-scores/generate-your-scores). Rolled ones are typed in. */
export type ScoreMethod = "array" | "points" | "own";

/** "Ability Score Point Costs": what each score costs of the 27 points. */
export const POINT_COSTS: Readonly<Record<number, number>> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINTS = 27;
/** "None of these increases can raise a score above 20." */
export const SCORE_MOST = 20;
/** What a Barbarian's and a Monk's feature of level 20 may raise a score to. */
export const SCORE_LAST = 25;
/** Four d6, the highest three: from 3 to 18. */
export const OWN_LOW = 3;
export const OWN_HIGH = 18;

export type Scores = Record<Ability, number>;

/** What a set of scores costs by the book's table, or nothing when one of them is not on the table. */
export function pointsSpent(scores: Scores): number | null {
  let spent = 0;
  for (const ability of ABILITIES) {
    const cost = POINT_COSTS[scores[ability]];
    if (cost === undefined) return null;
    spent += cost;
  }
  return spent;
}

/** What is wrong with six scores made one of the three ways, or nothing. */
export function scoresProblem(method: ScoreMethod, scores: Scores): string {
  const all = ABILITIES.map((ability) => scores[ability]);
  if (all.some((n) => !Number.isInteger(n))) return "Each score is a whole number.";
  if (method === "array") {
    const sorted = [...all].sort((x, y) => y - x);
    return sorted.every((n, i) => n === STANDARD_ARRAY[i]) ? "" : "The Standard Array is 15, 14, 13, 12, 10 and 8: each of them goes to one ability.";
  }
  if (method === "points") {
    const spent = pointsSpent(scores);
    if (spent === null) return "With Point Cost, each score is from 8 to 15.";
    return spent > POINTS ? `Those scores cost ${spent} points, and the book gives ${POINTS}.` : "";
  }
  return all.every((n) => n >= OWN_LOW && n <= OWN_HIGH) ? "" : `A rolled score is from ${OWN_LOW} to ${OWN_HIGH}.`;
}

/** How a background raises the scores (step-3-ability-scores/adjust-ability-scores): one by 2 and another by 1, or all three by 1. */
export interface Raise {
  pattern: "2-1" | "1-1-1";
  two: Ability | null;
  one: Ability | null;
}

// ---- spells: what the class tables give ---------------------------------------------------

/** The "Cantrips" column of each spellcasting class's Features table, levels 1 to 20. */
export const CANTRIPS: Readonly<Record<string, readonly number[]>> = {
  bard: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  cleric: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
  druid: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  sorcerer: [4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
  warlock: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  wizard: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
};

/** The "Prepared Spells" column of each spellcasting class's Features table, levels 1 to 20. */
export const PREPARED: Readonly<Record<string, readonly number[]>> = {
  bard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  cleric: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  druid: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  paladin: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
  ranger: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
  sorcerer: [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  wizard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
};

// ---- starting equipment ---------------------------------------------------------------------

/** One of the lettered choices of a "Starting Equipment" line. */
export interface EquipmentOption {
  /** "A", "B" or "C". */
  key: string;
  /** Each thing it names, as printed, without the gold. */
  items: string[];
  /** The GP it gives. */
  gold: number;
  /** The choice as the book prints it. */
  text: string;
}

const tidy = (text: string): string => text.replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();

/**
 * "Choose A or B: (A) Greataxe, 4 Handaxes, Explorer's Pack, and 15 GP; or
 * (B) 75 GP", as a class and a background both print it.
 */
export function readStartingEquipment(text: string): EquipmentOption[] {
  const out: EquipmentOption[] = [];
  for (const m of tidy(text).matchAll(/\(([A-C])\)\s*([^;]*)/g)) {
    const body = (m[2] ?? "").replace(/[\s,]*\bor\s*$/i, "").trim();
    const items: string[] = [];
    let gold = 0;
    for (const raw of body.split(",")) {
      const item = raw.replace(/^\s*and\s+/i, "").trim();
      if (!item) continue;
      const gp = /^(\d+) GP$/i.exec(item);
      if (gp) gold += Number(gp[1]);
      else items.push(item);
    }
    out.push({ key: m[1] ?? "", items, gold, text: body });
  }
  return out;
}

/** What a choice of equipment gives a fight: armour, a Shield, weapons. The rest is carried and named. */
export interface Gear {
  armor: ArmorEntry | null;
  shield: ArmorEntry | null;
  weapons: { weapon: WeaponEntry; count: number }[];
  /** Everything else it names, as printed. */
  other: string[];
}

/** The book's tables a maker looks things up in. */
export interface MakerBook {
  armor: readonly ArmorEntry[];
  weapons: readonly WeaponEntry[];
  spells: readonly SpellEntry[];
  /** The feats the world has of its own. */
  feats?: readonly OwnFeat[];
}

const same = (x: string, y: string): boolean => tidy(x).toLowerCase() === tidy(y).toLowerCase();

/** Finds what the items of an equipment choice are in the book's armour and weapon tables. */
export function gearOf(items: readonly string[], book: Pick<MakerBook, "armor" | "weapons">): Gear {
  const gear: Gear = { armor: null, shield: null, weapons: [], other: [] };
  for (const item of items) {
    const counted = /^(\d+)\s+(.+)$/.exec(item);
    const count = counted ? Number(counted[1]) : 1;
    const name = counted ? (counted[2] ?? "") : item;
    // "Druidic Focus (Quarterstaff)": the thing in brackets is what it is.
    const inner = /\(([^)]+)\)\s*$/.exec(name)?.[1];
    const tries = [name, name.replace(/s$/, ""), ...(inner ? [inner] : [])];
    const armor = book.armor.find((entry) => tries.some((t) => same(t, entry.name)));
    if (armor) {
      if (/^\+/.test(armor.armorClass.trim())) gear.shield = armor;
      else gear.armor = armor;
      continue;
    }
    const weapon = book.weapons.find((entry) => tries.some((t) => same(t, entry.name)));
    if (weapon) {
      const had = gear.weapons.find((w) => w.weapon.id === weapon.id);
      if (had) had.count += count;
      else gear.weapons.push({ weapon, count });
      continue;
    }
    gear.other.push(item);
  }
  return gear;
}

/**
 * Whether a class is proficient with a weapon, from its "Weapon
 * Proficiencies" line: "Simple and Martial weapons", "Simple weapons", or
 * "Simple weapons and Martial weapons that have the Finesse or Light
 * property".
 */
export function proficientWith(cls: Pick<ClassEntry, "coreTraits">, weapon: Pick<WeaponEntry, "category" | "properties">): boolean {
  const line = tidy(cls.coreTraits["Weapon Proficiencies"] ?? "");
  // All that a class gives somebody who began with another (rulebook-multi.ts).
  if (/^Martial weapons$/i.test(line)) return !/^Simple/i.test(weapon.category);
  if (/^Simple/i.test(weapon.category)) return /\bSimple\b/i.test(line);
  if (/\bSimple and Martial weapons\b/i.test(line)) return true;
  const only = /Martial weapons that have the (.+?) property/i.exec(line);
  if (!only) return false;
  const wanted = (only[1] ?? "").split(/\s+or\s+|,\s*/i).map((p) => p.trim().toLowerCase());
  return weapon.properties.some((p) => wanted.some((w) => p.toLowerCase().startsWith(w)));
}

// ---- the plan: what there is to choose ------------------------------------------------------

export interface ToolChoice {
  from: "class" | "background";
  count: number;
  among: ToolId[];
}

export interface EquipmentChoice {
  from: "class" | "background";
  options: (EquipmentOption & { gear: Gear })[];
}

/** Everything a class, a level, a background and a species leave to choose. */
export interface MakerPlan {
  level: number;
  /** Where the book suggests this class puts the Standard Array. */
  suggested: Scores;
  /** The three abilities the background raises. Empty with no background. */
  raises: Ability[];
  /** How many Ability Score Improvements the class has had by this level, and at which levels. */
  improvements: number[];
  /** Skills of the class's list: how many, from which, and which the background has given already. */
  classSkills: { count: number; from: SkillId[]; given: SkillId[] } | null;
  /** The one skill a species gives a choice of. */
  speciesSkill: { among: SkillId[] } | null;
  /** Expertise: in how many skills, and among which when the book names them. */
  expertise: { count: number; among: SkillId[] | null } | null;
  tools: ToolChoice[];
  equipment: EquipmentChoice[];
  /** A class that casts: how many cantrips and prepared spells, up to which level, and its list. */
  spells: { ability: Ability; cantrips: number; prepared: number; maxLevel: number; list: SpellEntry[]; /** A Wizard: their prepared spells are chosen from a spellbook, which is chosen first. */ spellbook?: true } | null;
  /** From level 3 a class has a subclass. The rule book prints one for each class, and this is it. Null below level 3. */
  subclass: { id: string; name: string } | null;
  /** The feat the background gives, by name ("Alert", "Magic Initiate (Cleric)"). Empty with no background. */
  feat: string;
}

const levelOf = (level: number): number => Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.round(level)));
const skillIds = SKILLS.map((s) => s.id);

export function makerPlan(cls: ClassEntry, level: number, background: BackgroundEntry | null, species: SpeciesEntry | null, book: MakerBook): MakerPlan {
  const key = classKey(cls);
  const lvl = levelOf(level);
  const extras = CLASS_EXTRAS[key];
  const array = STANDARD_ARRAY_BY_CLASS[key];
  const suggested = Object.fromEntries(ABILITIES.map((ability, i) => [ability, array?.[i] ?? 10])) as Scores;

  const given = background ? readSkills(background.skillProficiencies) : [];
  const choice = readSkillChoice(cls.coreTraits["Skill Proficiencies"] ?? "");
  const more = (extras?.skills ?? []).filter((s) => lvl >= s.level).reduce((n, s) => n + s.count, 0);
  const fromSpecies = species ? SPECIES_SKILLS[speciesKey(species)] : undefined;
  const expert = (extras?.expertise ?? []).filter((e) => lvl >= e.level);

  const tools: ToolChoice[] = [];
  for (const [from, text] of [
    ["class", cls.coreTraits["Tool Proficiencies"] ?? ""],
    ["background", background?.toolProficiency ?? ""],
  ] as const) {
    const gift = readToolGift(text);
    if (!gift?.choose) continue;
    const groups = gift.choose.groups;
    tools.push({ from, count: gift.choose.count, among: TOOLS.filter((t) => groups.includes(t.group)).map((t) => t.id) });
  }

  const equipment: EquipmentChoice[] = [];
  for (const [from, text] of [
    ["class", cls.coreTraits["Starting Equipment"] ?? ""],
    ["background", background?.equipment ?? ""],
  ] as const) {
    const options = readStartingEquipment(text).map((o) => ({ ...o, gear: gearOf(o.items, book) }));
    if (options.length > 0) equipment.push({ from, options });
  }

  const slots = slotsFor(key, lvl);
  const maxLevel = slots ? (slots.pact ? slots.pact.level : slots.slots.reduce((top, n, i) => (n > 0 ? i + 1 : top), 0)) : 0;
  const prepared = PREPARED[key]?.[lvl - 1] ?? 0;
  const spells =
    slots && prepared > 0
      ? {
          ability: slots.ability,
          cantrips: CANTRIPS[key]?.[lvl - 1] ?? 0,
          prepared,
          maxLevel,
          // classes/bard/bard-class-features/level-10-magical-secrets: from level 10 a Bard's prepared spells may come
          // "from the Bard, Cleric, Druid, and Wizard spell lists". Cantrips are not prepared spells, and stay the Bard's own.
          list: book.spells
            .filter((s) => s.level <= maxLevel && (s.classes.includes(cls.name) || (key === "bard" && lvl >= 10 && s.level >= 1 && SECRET_LISTS.some((c) => s.classes.includes(c)))))
            .sort((x, y) => x.level - y.level || x.name.localeCompare(y.name)),
          ...(key === BOOK_CLASS ? { spellbook: true as const } : {}),
        }
      : null;

  return {
    level: lvl,
    suggested,
    raises: background ? ABILITIES.filter((ability) => background.abilityScores.some((n) => abilityFrom(n) === ability)) : [],
    improvements: (extras?.improvements ?? []).filter((l) => l <= lvl),
    classSkills: choice && choice.count + more > 0 ? { count: choice.count + (choice.any ? 0 : more), from: choice.from, given: skillIds.filter((id) => given.includes(id)) } : null,
    speciesSkill: fromSpecies ? { among: fromSpecies.among ?? skillIds } : null,
    expertise: expert.length > 0 ? { count: expert.reduce((n, e) => n + e.count, 0), among: expert.find((e) => e.among)?.among ?? null } : null,
    tools,
    equipment,
    spells,
    subclass: lvl >= SUBCLASS_LEVEL ? subclassOf(key) : null,
    feat: background ? tidy(background.feat.replace(/\(see [^)]*\)/gi, "")) : "",
  };
}

// ---- the choices -----------------------------------------------------------------------------

export interface MakerChoices {
  method: ScoreMethod;
  /** The six scores before anything raises them. */
  scores: Scores;
  /** How the background raises them. Null: not chosen yet. */
  raise: Raise | null;
  /** Each Ability Score Improvement: where its two points go. The same ability twice raises it by 2. */
  improvements: (Ability | null)[][];
  /**
   * The feats taken with a level, by that level. A level of the plan's `improvements` with none here is the Ability
   * Score Improvement itself. Level 19 is the Epic Boon's, and has no place among the improvements.
   */
  feats?: TakenFeats;
  classSkills: SkillId[];
  speciesSkill: SkillId | null;
  expertise: SkillId[];
  /** The tools picked, one list for each of the plan's tool choices. */
  tools: ToolId[][];
  /** The letter picked, one for each of the plan's equipment choices. Null: not chosen yet. */
  equipment: (string | null)[];
  /** Cantrips and spells, by their names in the rule book. */
  cantrips: string[];
  spells: string[];
  /**
   * A Wizard's spellbook: the level 1+ spells in it, by name. Their prepared spells (`spells`) are chosen from it.
   * Left out by choices made before the app kept a spellbook: the book then starts as the spells they prepared.
   */
  spellbook?: string[];
  /** Their subclass is the one the rule book prints for the class. It gives nothing before level 3. */
  subclass: boolean;
  /** The class's own choices: Fighting Style, Weapon Mastery, an Order, Metamagic, Eldritch Invocations and the like. */
  picks: Picks;
}

/** Where a maker starts: the scores as the book suggests them for the class, and nothing else chosen. */
export function startChoices(plan: MakerPlan): MakerChoices {
  return {
    method: "array",
    scores: { ...plan.suggested },
    raise: null,
    improvements: plan.improvements.map(() => [null, null]),
    classSkills: [],
    speciesSkill: null,
    expertise: [],
    tools: plan.tools.map(() => []),
    equipment: plan.equipment.map(() => null),
    cantrips: [],
    spells: [],
    ...(plan.spells?.spellbook ? { spellbook: [] } : {}),
    subclass: false,
    picks: {},
  };
}

const listed = (items: readonly string[], last: "or" | "and" = "and"): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`);
const times = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const an = (word: string): string => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`);
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

/** "Strength by 2 and Dexterity by 1", for what was added to each score. */
function raisedWords(plus: Partial<Scores>): string {
  return listed(ABILITIES.filter((ability) => (plus[ability] ?? 0) > 0).map((ability) => `${ABILITY_NAME[ability]} by ${plus[ability]}`));
}

export interface MadeCharacter extends StartedSheet {
  /** What is still to choose, a line each. The sheet can be taken with these open. */
  open: string[];
  /** Choices that go against the book. The sheet is not to be taken while there are any. */
  problems: string[];
  /** The six scores as they end up. */
  scores: Scores;
  /** What there is to choose at each level that gives a feat, lowest first. */
  feats: FeatSlot[];
  /** The class's own choices at this level, as they stand with the answers given: what the steps ask under "What the class lets them choose". */
  picks: ClassPick[];
  /** The spells they have prepared whatever they choose. They are not chosen, and count against nothing. */
  always: AlwaysSpell[];
  /** How many cantrips they choose from the class's own list: the table's number, and one more for a Thaumaturge or a Magician. */
  cantrips: number;
}

/** One level that gives a feat, as it is asked about. */
export interface FeatSlot {
  level: number;
  /** Everything there is, the improvement itself among it. What they do not qualify for says why. */
  options: PickOption[];
  /** What was taken, or nothing while nothing is: an improvement level starts as the improvement. */
  taken: TakenFeat | null;
  /** Their class, for a feat that asks for a saving throw it does not give. */
  cls: ClassKey | null;
}

/** What else somebody has that a feat is held against. */
export interface FeatsBeside {
  /** The feats they have from anywhere but their levels, by id. */
  had?: readonly string[];
}

/** One class of a character, as the scores and the whole sheet are worked out from it. */
export interface ScorePart {
  cls: ClassEntry;
  plan: MakerPlan;
  choices: MakerChoices;
  own?: OwnSubclass | undefined;
}
export interface Settled {
  final: Scores;
  words: string;
  open: string[];
  problems: string[];
  /** What there is to choose at each level that gives a feat, a list for each class. */
  feats: FeatSlot[][];
}

/**
 * The six scores as the levels left them: the background's raise, then each improvement and feat in the order the levels
 * were gained, whichever class gave it. A feat is held to what stood at the time: "level" is the character's, and the
 * classes are those they had by then. `order`: the class of each character level, which one class alone does not need.
 */
export function settleScores(parts: readonly ScorePart[], order: readonly string[], background: BackgroundEntry | null, book: MakerBook, had: readonly string[] = []): Settled {
  const { cls, plan, choices } = parts[0]!;
  const many = parts.length > 1;
  const open: string[] = [];
  const problems: string[] = [];
  const wrong = scoresProblem(choices.method, choices.scores);
  const base = wrong ? plan.suggested : choices.scores;
  if (wrong) problems.push(wrong);
  const how =
    choices.method === "array"
      ? ABILITIES.every((ability) => base[ability] === plan.suggested[ability])
        ? `The scores are the Standard Array, placed as the book suggests for ${an(cls.name)}.`
        : "The scores are the Standard Array, placed as chosen."
      : choices.method === "points"
        ? `The scores were bought with ${pointsSpent(base) ?? 0} of the book's ${POINTS} points.`
        : "The scores were typed in, as rolled or agreed at your table.";
  const words = [how];
  const final = { ...base };
  if (background) {
    const raise = choices.raise;
    const plus: Partial<Scores> = {};
    if (!raise) {
      open.push(`Scores: ${an(background.name)} raises ${listed(plan.raises.map((x) => ABILITY_NAME[x]))}, one of them by 2 and another by 1, or all three by 1.`);
    } else if (raise.pattern === "1-1-1") {
      for (const ability of plan.raises) plus[ability] = 1;
    } else if (!raise.two || !raise.one) {
      open.push("Scores: say which score the background raises by 2 and which by 1.");
    } else if (raise.two === raise.one || !plan.raises.includes(raise.two) || !plan.raises.includes(raise.one)) {
      problems.push(`${background.name} raises one of ${listed(plan.raises.map((x) => ABILITY_NAME[x]), "or")} by 2 and a different one of them by 1.`);
    } else {
      plus[raise.two] = 2;
      plus[raise.one] = 1;
    }
    if (Object.keys(plus).length > 0) {
      for (const ability of ABILITIES) final[ability] += plus[ability] ?? 0;
      words.push(`${background.name} raised ${raisedWords(plus)}.`);
    }
  }
  const feats: FeatSlot[][] = parts.map(() => []);
  /** Their level in each class by now, and their level as a character. */
  const levels = parts.map(() => 0);
  const reached = (): number => levels.reduce((n, l) => n + l, 0);
  const holder = (): FeatHolder => ({
    cls: classKeyOf(cls.id),
    level: reached(),
    scores: { ...final },
    had: [...had, ...parts.flatMap((p) => (styleFrom(classKeyOf(p.cls.id)) > 0 ? (p.choices.picks.style ?? []) : [])), ...feats.flatMap((slots) => slots.flatMap((s) => (s.taken ? [s.taken.id] : [])))],
    own: parts[0]!.own,
    feats: book.feats,
    picks: choices.picks,
    ...(many ? { classes: parts.flatMap((p, i) => (levels[i]! > 0 ? [{ cls: classKeyOf(p.cls.id)!, level: levels[i]!, own: p.own, picks: p.choices.picks }] : [])) } : {}),
  });
  /** "level 4", and "Rogue level 4" where there is more than one class. */
  const named = (p: number, at: number): string => (many ? `${parts[p]!.cls.name} level ${at}` : `level ${at}`);
  /** Scores a boon raised above what an improvement may: nothing else holds them to 20. */
  const beyond = new Set<Ability>();
  const featPlus: Partial<Scores> = {};
  /** The feat of one level, held to what it asks for as things stood then, and the score it raises. */
  const take = (p: number, at: number): TakenFeat | null => {
    const h = holder();
    const taken = parts[p]!.choices.feats?.[at] ?? null;
    const feat = featEntry(taken?.id, book.feats);
    if (taken && feat) {
      const why = featWhy(feat, h);
      if (why) problems.push(`${feat.name}, at ${named(p, at)}: ${why}`);
      if (feat.raises && !why) {
        const { among, most } = feat.raises;
        if (!taken.ability) open.push(`Scores: ${feat.name} (${named(p, at)}) raises ${listed(among.map((a) => ABILITY_NAME[a]), "or")} by 1.`);
        else if (raiseWhy(feat, taken.ability, h.cls)) problems.push(raiseWhy(feat, taken.ability, h.cls));
        else if (final[taken.ability] >= most) problems.push(`${feat.name} raises a score to ${most} at most: ${ABILITY_NAME[taken.ability]} is there already.`);
        else {
          final[taken.ability] += 1;
          if (most > SCORE_MOST) beyond.add(taken.ability);
          featPlus[taken.ability] = (featPlus[taken.ability] ?? 0) + 1;
        }
      }
    }
    feats[p]!.push({ level: at, options: featOptions(h), taken, cls: h.cls });
    return taken;
  };
  const steps = many ? order.map((key) => parts.findIndex((p) => classKey(p.cls) === key)) : Array.from({ length: plan.level }, () => 0);
  if (parts.some((p) => p.plan.improvements.length > 0)) {
    const plus: Partial<Scores> = {};
    let unplaced = 0;
    const improving: string[] = [];
    for (const p of steps) {
      const at = (levels[p]! += 1);
      const i = parts[p]!.plan.improvements.indexOf(at);
      if (i < 0 || take(p, at)) continue;
      improving.push(named(p, at));
      const pair = parts[p]!.choices.improvements[i] ?? [];
      for (const slot of [0, 1]) {
        const ability = pair[slot];
        if (ability && ABILITIES.includes(ability)) {
          plus[ability] = (plus[ability] ?? 0) + 1;
          final[ability] += 1;
        } else unplaced += 1;
      }
    }
    if (Object.keys(plus).length > 0) words.push(`Ability Score Improvements raised ${raisedWords(plus)}.`);
    if (unplaced > 0) {
      open.push(
        `Scores: ${times(unplaced, "point", "points")} of ${times(improving.length, "Ability Score Improvement", "Ability Score Improvements")} (${listed(improving)}) ${unplaced === 1 ? "is" : "are"} not placed. Each improvement raises one score by 2 or two scores by 1, or is traded for another feat.`,
      );
    }
  }
  levels.splice(0, levels.length, ...parts.map((p) => p.plan.level));
  let over = ABILITIES.filter((ability) => final[ability] > SCORE_MOST && !beyond.has(ability));
  // The feature of level 19: "You gain an Epic Boon feat (see "Feats") or another feat of your choice for which you qualify."
  const last = parts.findIndex((p) => p.plan.level >= BOON_LEVEL);
  if (last >= 0) {
    const taken = take(last, BOON_LEVEL);
    if (!taken) open.push(`Scores: ${named(last, BOON_LEVEL)} gives an Epic Boon or another feat, and none is chosen.`);
    else if (taken.id === IMPROVE) {
      const placed = (taken.points ?? []).filter((a): a is Ability => a !== null);
      for (const a of placed) {
        final[a] += 1;
        featPlus[a] = (featPlus[a] ?? 0) + 1;
      }
      over = ABILITIES.filter((a) => final[a] > SCORE_MOST && !beyond.has(a));
      if (placed.length < 2) open.push(`Scores: ${times(2 - placed.length, "point", "points")} of the Ability Score Improvement of level ${BOON_LEVEL}.`);
    }
  }
  if (Object.keys(featPlus).length > 0) words.push(`Feats raised ${raisedWords(featPlus)}.`);
  if (over.length > 0) {
    problems.push(`No score can be raised above ${SCORE_MOST}: ${listed(over.map((x) => ABILITY_NAME[x]))} would be.`);
    for (const ability of over) final[ability] = SCORE_MOST;
  }
  // A class's last feature raises two scores by 4, "to a maximum of 25" (Primal Champion, Body and Mind). No choice in it.
  const ends = CLASS_EXTRAS[classKey(cls)]?.raises;
  if (ends && plan.level >= ends.level) {
    for (const ability of ends.abilities) final[ability] = Math.min(SCORE_LAST, final[ability] + 4);
    words.push(`${ends.name} raised ${listed(ends.abilities.map((x) => ABILITY_NAME[x]))} by 4 each, to ${SCORE_LAST} at most.`);
  }
  return { final, words: words.join(" "), open, problems, feats };
}

/** What one class of somebody with more than one has to know of the rest of them. */
export interface PartIn {
  /** Which of their classes it is: 0 for the one they began with. */
  at: number;
  /** Their level as a character, which the Proficiency Bonus goes by. */
  total: number;
  settled: Settled;
  /** The skills they have from their other classes. */
  known: readonly SkillId[];
  /** Those of them from the classes before this one: they cannot be chosen again. */
  taken: readonly SkillId[];
  /** Where their Expertise went already. */
  expert: readonly SkillId[];
  /** Whether they are proficient with a weapon, by any class. */
  proficient: (w: WeaponEntry) => boolean;
  /** What their other classes' choices add to an attack, and their level as a Monk. */
  ranged: number;
  masteries: Gifts["masteries"];
  monk: number;
  worn?: { armor: ArmorEntry | null; shield: ArmorEntry | null };
}

/**
 * The sheet a class, a level, a background, a species and the choices made
 * so far come to. Every choice is held against the book before it is used:
 * one that breaks a rule is named in `problems` and left out of the sheet.
 */
export function makeCharacter(
  cls: ClassEntry,
  level: number,
  background: BackgroundEntry | null,
  species: SpeciesEntry | null,
  choices: MakerChoices,
  book: MakerBook,
  opts: { full?: boolean; /** A subclass of their world, for what it changes of the class's own choices. */ own?: OwnSubclass; /** It is one class of several (makeWhole). */ part?: PartIn } & FeatsBeside = {},
): MadeCharacter {
  const plan = makerPlan(cls, level, background, species, book);
  const open: string[] = [];
  const problems: string[] = [];
  const after: string[] = [];
  const made: Made = {};
  const monk = opts.part ? opts.part.monk : classKey(cls) === "monk" ? plan.level : 0;

  // Step 3: the scores, what the background adds, and the Ability Score Improvements of the levels gained.
  const part = opts.part;
  const total = part?.total ?? plan.level;
  const settled = part?.settled ?? settleScores([{ cls, plan, choices, own: opts.own }], [], background, book, opts.had);
  // Of several classes, the one who puts them together says these once.
  if (!part) {
    open.push(...settled.open);
    problems.push(...settled.problems);
  }
  const { final } = settled;
  const slots = settled.feats[part?.at ?? 0] ?? [];
  made.scores = { final, words: settled.words };

  // Steps 1 and 2: skills, Expertise and tools.
  const proficient = new Set<SkillId>(plan.classSkills?.given ?? (background ? readSkills(background.skillProficiencies) : []));
  if (plan.classSkills) {
    const { count, from } = plan.classSkills;
    const given = [...plan.classSkills.given, ...(part?.taken ?? [])];
    const picked = unique(choices.classSkills);
    const bad = picked.filter((id) => !from.includes(id) || given.includes(id));
    if (bad.length > 0) problems.push(`${listed(bad.map((id) => skillOf(id)?.name ?? id))} cannot be chosen as a skill of ${an(cls.name)} here: it is not on the class's list, or the background gives it already.${part && part.at > 0 ? " Nor is one they have from another class." : ""}`);
    else if (picked.length > count) problems.push(`${an(cls.name).replace(/^a/, "A")} of level ${plan.level} chooses ${times(count, "skill", "skills")} from the class's list, and ${picked.length} are ticked.`);
    else {
      made.classSkills = picked;
      for (const id of picked) proficient.add(id);
      if (picked.length < count) open.push(`Skills: ${times(count - picked.length, "more skill", "more skills")} from the class's list.`);
    }
  }
  if (plan.speciesSkill && species) {
    const id = choices.speciesSkill;
    if (!id) open.push(`Skills: the one ${an(species.name)} is proficient in besides.`);
    else if (!plan.speciesSkill.among.includes(id)) problems.push(`${an(species.name).replace(/^a/, "A")} is proficient in one of ${listed(plan.speciesSkill.among.map((x) => skillOf(x)?.name ?? x), "or")}.`);
    else if (proficient.has(id)) problems.push(`They are proficient in ${skillOf(id)?.name ?? id} already. Choose another for the species.`);
    else {
      made.speciesSkill = id;
      proficient.add(id);
    }
  }
  // What their other classes gave: not to be chosen again, and Expertise can go to it.
  for (const id of part?.known ?? []) proficient.add(id);
  made.known = part?.known;
  // The class's own choices. One that is not allowed is named and left out; the rest give what they give.
  const sub = plan.subclass !== null && choices.subclass;
  const styles = slots.flatMap((x) => (x.taken && featEntry(x.taken.id, book.feats)?.kind === "style" ? [x.taken.id] : []));
  const picks = classPicks({ cls: cls.id, level: plan.level, sub, picks: choices.picks, ...(styles.length > 0 ? { styles } : {}), proficient: part?.proficient ?? ((w) => proficientWith(cls, w)), skills: [...proficient], ...(plan.spells ? { cantrips: { names: choices.cantrips, of: plan.spells.cantrips } } : {}), ...(opts.own ? { own: opts.own } : {}) }, book);
  const asked = pickState(picks, choices.picks);
  problems.push(...asked.problems);
  open.push(...asked.open);
  const answers = keptPicks(picks, choices.picks);
  // A Fighting Style taken as a feat counts beside the one of the class.
  const gifts = giftsOf({ cls: cls.id, level: plan.level, sub, picks: styles.length > 0 ? { ...answers, style: [...(answers.style ?? []), ...styles] } : answers }, book);
  for (const id of gifts.skills) proficient.add(id as SkillId);
  const always = alwaysPrepared({ cls: cls.id, level: plan.level, sub, picks: answers }, book);
  made.picks = answers;
  made.gifts = gifts;
  made.always = always;
  if (plan.subclass) {
    made.subclass = choices.subclass;
    if (!choices.subclass) open.push(`Subclass: the rule book prints one for ${an(cls.name)}, the ${plan.subclass.name}. Tick it to have its features.`);
  }

  if (plan.expertise) {
    const { count, among } = plan.expertise;
    const picked = unique(choices.expertise);
    const twice = picked.filter((id) => part?.expert.includes(id));
    const bad = picked.filter((id) => !proficient.has(id) || (among !== null && !among.includes(id)));
    if (twice.length > 0) problems.push(`They have Expertise in ${listed(twice.map((id) => skillOf(id)?.name ?? id))} from another class already. Choose another skill.`);
    if (bad.length > 0) problems.push(`Expertise goes to a skill they are proficient in${among ? `, one of ${listed(among.map((x) => skillOf(x)?.name ?? x), "or")}` : ""}: ${listed(bad.map((id) => skillOf(id)?.name ?? id))} is not.`);
    else if (picked.length > count) problems.push(`They have Expertise in ${times(count, "skill", "skills")}, and ${picked.length} are ticked.`);
    else {
      made.expertise = picked;
      if (picked.length < count) open.push(`Expertise: ${times(count - picked.length, "more skill", "more skills")}.`);
    }
  }
  if (plan.tools.length > 0) {
    const tools: ToolId[] = [];
    let fine = true;
    plan.tools.forEach((choice, i) => {
      const picked = unique(choices.tools[i] ?? []);
      const giver = choice.from === "class" ? cls.name : (background?.name ?? "The background");
      if (picked.some((id) => !choice.among.includes(id)) || picked.length > choice.count) {
        problems.push(`${giver} gives ${times(choice.count, "tool", "tools")} of a kind the book names. Choose again under Tools.`);
        fine = false;
        return;
      }
      tools.push(...picked);
      if (picked.length < choice.count) open.push(`Tools: ${times(choice.count - picked.length, "more", "more")} for ${giver}.`);
    });
    if (fine) made.tools = unique(tools);
  }

  // Starting equipment: what is worn, and an attack for each weapon. Light keeps neither, so there it is not asked for.
  if (opts.full && plan.equipment.length > 0) {
    let armor: ArmorEntry | null = null;
    let shield: ArmorEntry | null = null;
    const weapons: WeaponEntry[] = [];
    const carried: string[] = [];
    let gold = 0;
    let chosen = 0;
    plan.equipment.forEach((choice, i) => {
      const key = choices.equipment[i] ?? null;
      const giver = choice.from === "class" ? cls.name : (background?.name ?? "The background");
      if (key === null) {
        open.push(`Equipment: ${giver}'s starting equipment, ${listed(choice.options.map((o) => o.key), "or")}.`);
        return;
      }
      const option = choice.options.find((o) => o.key === key);
      if (!option) {
        problems.push(`${giver}'s starting equipment is ${listed(choice.options.map((o) => o.key), "or")}.`);
        return;
      }
      chosen += 1;
      armor = option.gear.armor ?? armor;
      shield = option.gear.shield ?? shield;
      for (const w of option.gear.weapons) {
        if (!weapons.some((x) => x.id === w.weapon.id)) weapons.push(w.weapon);
        if (w.count > 1) carried.push(`${w.count} ${w.weapon.name}s`);
      }
      carried.push(...option.gear.other);
      gold += option.gold;
    });
    if (chosen > 0) {
      if (part?.worn) ({ armor, shield } = part.worn);
      made.worn = { armor, shield };
      const sheetSoFar = { scores: final, proficiency: proficiencyAtLevel(total) };
      const martial = featFeatures({ cls: cls.id, level: plan.level, choices, ownFeats: book.feats }).some((f) => f.gives?.martial && f.level <= plan.level);
      const attacks: Attack[] = weapons.map((w) => {
        // A Protector and a Warden are proficient with Martial weapons, whatever the class's own line says.
        const plain = attackFromWeapon(w, sheetSoFar, { proficient: (part?.proficient(w) ?? proficientWith(cls, w)) || ((gifts.martial || martial) && /^Martial/i.test(w.category)) });
        const attack = monk > 0 && !armor && !shield ? asMonkWeapon(plain, w, sheetSoFar, monk) : plain;
        // feats/feat-descriptions/fighting-style-feats/archery: "a +2 bonus to attack rolls you make with Ranged weapons".
        const ranged = Math.max(gifts.ranged, part?.ranged ?? 0);
        if (ranged > 0 && /Ranged/i.test(w.category)) attack.bonus += ranged;
        const mastery = gifts.masteries[w.id] ?? part?.masteries[w.id];
        if (mastery) attack.rider = `${attack.rider} Mastery, ${mastery}: ${MASTERY_WORDS[mastery] ?? ""}`.trim();
        return attack;
      });
      if (attacks.length > 0) made.attacks = attacks;
      const also = [...carried, ...(gold > 0 ? [`${gold} GP`] : [])];
      if (also.length > 0) after.push(`They also carry ${listed(also)}. A sheet keeps no list of belongings: note what matters on their page.`);
      if (!armor && !shield && weapons.length === 0) after.push("The equipment chosen has no armour and no weapon in it. Add what they buy by hand: armour beside the Armor Class box, weapons under Attacks.");
    }
  }

  // A Monk's own Unarmed Strike (Martial Arts), which the one everyone has does not know.
  if (classKey(cls) === "monk" && opts.full) made.attacks = [...(made.attacks ?? []), unarmedStrike({ scores: final, proficiency: proficiencyAtLevel(total) }, plan.level)];

  // classes/warlock/eldritch-invocation-options/pact-of-the-blade: "you have proficiency with the weapon", "you can use
  // your Charisma modifier for the attack and damage rolls instead of using Strength or Dexterity; and you can cause
  // the weapon to deal Necrotic, Psychic, or Radiant damage or its normal damage type".
  const pact = opts.full && gifts.pact ? book.weapons.find((w) => w.id === gifts.pact!.weapon) : undefined;
  if (pact) {
    const attack = pactAttack(pact, { scores: final, proficiency: proficiencyAtLevel(total) }, gifts.pact!.kind);
    const mastery = gifts.masteries[pact.id] ?? part?.masteries[pact.id];
    if (mastery) attack.rider = `${attack.rider} Mastery, ${mastery}: ${MASTERY_WORDS[mastery] ?? ""}`.trim();
    const others = (made.attacks ?? []).filter((a) => a.name !== attack.name);
    made.attacks = [attack, ...others];
  }

  // Spells, which Light does not keep either.
  if (opts.full && plan.spells) {
    const { prepared, maxLevel, list } = plan.spells;
    const cantrips = plan.spells.cantrips + gifts.moreCantrips;
    const find = (name: string): SpellEntry | undefined => list.find((s) => same(s.name, name));
    // A spell they always have prepared is theirs already, and choosing it would waste the choice.
    const theirs = (name: string): boolean => always.some((a) => !a.self && same(a.name, name));
    const small = unique(choices.cantrips).filter((n) => !theirs(n));
    const big = unique(choices.spells).filter((n) => !theirs(n));
    // classes/wizard/wizard-class-features/level-1-spellcasting, "Spellbook" and "Prepared Spells of Level 1+":
    // what the class has put in the book by this level, and "choose four spells from your spellbook".
    // Choices made before the app kept a spellbook have none: it starts as the spells they prepared.
    const savant = savantOf(sub === true, opts.own);
    const inIt = plan.spells.spellbook ? bookNames(choices.spellbook ?? big) : [];
    const spellbookProblem = (): string => {
      const not = inIt.filter((n) => !((find(n)?.level ?? 0) >= 1));
      if (not.length > 0) return `${listed(not)} ${not.length === 1 ? "is" : "are"} in the spellbook and not on the Wizard's spell list at a level they can cast (level 1 to ${maxLevel}).`;
      const wrongBook = bookProblem(
        inIt.map((n) => find(n)!),
        plan.level,
        savant,
      );
      if (wrongBook) return wrongBook;
      // classes/wizard/wizard-class-features/level-18-spell-mastery and level-20-signature-spells: both are chosen "in your spellbook".
      const mastered = always.filter((a) => (a.from === "Spell Mastery" || a.from === "Signature Spells") && !inBook(inIt, a.name));
      if (mastered.length > 0) {
        const names = mastered.map((a) => a.name);
        return `${listed(names)} ${names.length === 1 ? "is" : "are"} chosen for ${listed(unique(mastered.map((a) => a.from)))} and not in the spellbook. The rule book has ${names.length === 1 ? "it" : "them"} chosen from the spellbook: add ${names.length === 1 ? "it" : "them"} to the book first.`;
      }
      const out = big.filter((n) => !inBook(inIt, n));
      return out.length > 0 ? `${listed(out)} ${out.length === 1 ? "is" : "are"} ticked as prepared and not in the spellbook. A Wizard prepares spells from their spellbook: add ${out.length === 1 ? "it" : "them"} to the book first.` : "";
    };
    const bad = [...small.filter((n) => find(n)?.level !== 0), ...big.filter((n) => !((find(n)?.level ?? 0) >= 1))];
    if (bad.length > 0) problems.push(`${listed(bad)} ${bad.length === 1 ? "is" : "are"} not on ${an(cls.name)}'s spell list at a level they can cast (up to level ${maxLevel}).`);
    else if (small.length > cantrips) problems.push(`${an(cls.name).replace(/^a/, "A")} of level ${plan.level} knows ${times(cantrips, "cantrip", "cantrips")}, and ${small.length} are ticked.`);
    else if (big.length > prepared) problems.push(`${an(cls.name).replace(/^a/, "A")} of level ${plan.level} has ${times(prepared, "prepared spell", "prepared spells")}, and ${big.length} are ticked.`);
    else if (plan.spells.spellbook && spellbookProblem()) problems.push(spellbookProblem());
    else {
      // Blessed Warrior and Druidic Warrior: cantrips of another class's list, which count as theirs.
      const other = gifts.cantrips.flatMap((n) => book.spells.filter((s) => same(s.name, n) && !small.some((x) => same(x, n))));
      const names = [...small.map((n) => find(n)!), ...other, ...big.map((n) => find(n)!)].sort((x, y) => x.level - y.level || x.name.localeCompare(y.name));
      made.spells = names.map((s): SheetSpell => ({ name: s.name, per: 0, asLevel: 0 }));
      if (small.length < cantrips) open.push(`Spells: ${times(cantrips - small.length, "more cantrip", "more cantrips")}.`);
      if (big.length < prepared) open.push(`Spells: ${times(prepared - big.length, "more spell", "more spells")} of level 1${maxLevel > 1 ? ` to ${maxLevel}` : ""}${plan.spells.spellbook ? " from the spellbook" : ""}.`);
      if (plan.spells.spellbook) {
        made.spellbook = inIt.map((n) => find(n)!.name);
        const more = bookOpen(inIt.length, plan.level, savant);
        if (more > 0) open.unshift(`Spellbook: ${times(more, "more spell", "more spells")} of level 1${maxLevel > 1 ? ` to ${maxLevel}` : ""}.`);
      }
    }
  }

  const started = sheetFromClass(cls, plan.level, background, species, { full: opts.full, made, ...(part ? { total } : {}) });
  return {
    sheet: started.sheet,
    left: [...open.map((line) => `Still to choose. ${line}`), ...started.left, ...after],
    open,
    problems,
    scores: final,
    feats: slots,
    picks,
    always,
    cantrips: (plan.spells?.cantrips ?? 0) + gifts.moreCantrips,
  };
}
