// Playing by the rule book, the Light way: what a world's switch can be set
// to, a person's sheet, and how one check is worked out. Shared by the server
// and the screen. Nothing here rolls a die, touches a world or asks an AI.
//
// Every number and rule in this file is the book's own (SRD 5.2.1). Beside
// each is the id of the section it comes from, as found in
// rulebooks/srd-5.2.1, so it can be looked up and checked.

import type { OwnGround } from "./rulebook-own-ground.ts";
import type { ConditionCard } from "./rules.ts";
import type { Ability } from "./rulebook.ts";
import type { ActWords } from "./rulebook-acts.ts";
import type { OwnSpell } from "./rulebook-own-spell.ts";
import type { Attack } from "./rulebook-attack.ts";
import type { FightState, Side } from "./rulebook-fight.ts";
import type { MapView } from "./rulebook-board.ts";
import type { InspireView } from "./rulebook-inspire.ts";
import type { DieHeld, MendOffer } from "./rulebook-mend.ts";
import type { FightCall } from "./rulebook-call.ts";
import type { StandingView, Vitals } from "./rulebook-full.ts";
import type { Challenge } from "./rulebook-encounter.ts";
import type { CreatureKind } from "./rulebook-kind.ts";
import type { Character, ExperienceView, OwnSpecies } from "./rulebook-levels.ts";
import type { OwnBackground } from "./rulebook-background.ts";
import type { OwnFeat } from "./rulebook-own-feat.ts";
import type { OwnSubclass } from "./rulebook-subclass.ts";
import { hasFeature, withLuck, type FeatureId } from "./rulebook-features.ts";
import type { GoodsOffer, GoodsView } from "./rulebook-goods.ts";
import { primalFits, primalWhy } from "./rulebook-rage.ts";
import type { AnswerOffer } from "./rulebook-answers.ts";
import { hindersOf, strOrDex, type Worn } from "./rulebook-armor.ts";
import type { UsesView } from "./rulebook-classes.ts";
import type { RestView } from "./rulebook-rest.ts";
import type { Readied, ReadyView } from "./rulebook-ready.ts";
import type { SearchView } from "./rulebook-search.ts";
import type { Casting, CastingView } from "./rulebook-spells.ts";
import type { SpellHold } from "./rulebook-spell-swap.ts";
import type { PickHold } from "./rulebook-pick-swap.ts";
import type { PathHold } from "./rulebook-path-swap.ts";
import type { Given } from "./rulebook-lasting.ts";

// ---- the switch -------------------------------------------------------------------

/**
 * How a world is played. "off" is how every world starts and how Cerberus
 * plays without the book. "light" adds sheets, checks and the book's
 * conditions, and nothing else of the book. "full" does all that Light does
 * and counts a fight as well: Hit Points, Armor Class, attacks and turns.
 */
export type RulebookMode = "off" | "light" | "full";

export const RULEBOOK_MODES: readonly RulebookMode[] = ["off", "light", "full"];

export interface RulebookSetting {
  mode: RulebookMode;
  /** Whether the narrator may ask for a check. Counts for nothing while the mode is "off". */
  narratorAsks: boolean;
  /**
   * Whether the dice may kill the player's own character. Counts only in a
   * world played the Full way, and is off unless switched on: with it off,
   * where the book says they die they are left unconscious and no longer
   * dying.
   */
  ownMayDie: boolean;
  /**
   * Whether the others on the player's side take their turns in a fight by themselves, as the enemies do. Counts only
   * in a world played the Full way. On unless switched off, and any one turn can be taken over on the fight's screen.
   */
  partyActs: boolean;
  /**
   * Whether a ranged attack is as good with an enemy within 5 feet as from
   * afar. There only in a world where the book's Disadvantage for it was
   * switched off, and then for everybody in it.
   */
  shotsFree?: true;
  /**
   * Whether enemies go by the plain rules for a turn, and do not weigh what they could do. There only in a world where
   * their thinking was switched off.
   */
  foesPlain?: true;
  /**
   * Whether an AI settles it when a companion's best few are worth nearly the same. There only in a world where it was
   * switched on, since each close call is one request more.
   */
  partyAsks?: true;
}

export const RULEBOOK_OFF: RulebookSetting = { mode: "off", narratorAsks: true, ownMayDie: false, partyActs: true };

// ---- abilities and skills ----------------------------------------------------------

/** playing-the-game/the-six-abilities */
export const ABILITIES: readonly Ability[] = ["str", "dex", "con", "int", "wis", "cha"];

export const ABILITY_NAME: Record<Ability, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

/** The Skills table of playing-the-game/proficiency/skill-proficiencies: each skill and the ability it most often goes with. */
export const SKILLS = [
  { id: "acrobatics", name: "Acrobatics", ability: "dex" },
  { id: "animal-handling", name: "Animal Handling", ability: "wis" },
  { id: "arcana", name: "Arcana", ability: "int" },
  { id: "athletics", name: "Athletics", ability: "str" },
  { id: "deception", name: "Deception", ability: "cha" },
  { id: "history", name: "History", ability: "int" },
  { id: "insight", name: "Insight", ability: "wis" },
  { id: "intimidation", name: "Intimidation", ability: "cha" },
  { id: "investigation", name: "Investigation", ability: "int" },
  { id: "medicine", name: "Medicine", ability: "wis" },
  { id: "nature", name: "Nature", ability: "int" },
  { id: "perception", name: "Perception", ability: "wis" },
  { id: "performance", name: "Performance", ability: "cha" },
  { id: "persuasion", name: "Persuasion", ability: "cha" },
  { id: "religion", name: "Religion", ability: "int" },
  { id: "sleight-of-hand", name: "Sleight of Hand", ability: "dex" },
  { id: "stealth", name: "Stealth", ability: "dex" },
  { id: "survival", name: "Survival", ability: "wis" },
] as const satisfies readonly { id: string; name: string; ability: Ability }[];

export type SkillId = (typeof SKILLS)[number]["id"];

export function skillOf(id: string): (typeof SKILLS)[number] | undefined {
  return SKILLS.find((s) => s.id === id);
}

/** Reads an ability from its name or its three letters, however it is capitalised. */
export function abilityFrom(text: string): Ability | undefined {
  const t = text.trim().toLowerCase();
  return ABILITIES.find((a) => a === t.slice(0, 3) && (t.length === 3 || ABILITY_NAME[a].toLowerCase() === t));
}

/** Reads a skill from its name or its id: "Sleight of Hand", "sleight-of-hand". */
export function skillFrom(text: string): SkillId | undefined {
  const t = text.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return SKILLS.find((s) => s.id === t)?.id;
}

// ---- tools --------------------------------------------------------------------------

/**
 * The tools of equipment/tools, each with the ability the book lists for a
 * check made with it. A Gaming Set and a Musical Instrument come in variants,
 * and "each requires a separate proficiency", so each variant is a tool here.
 */
export const TOOLS = [
  // equipment/tools/artisans-tools
  { id: "alchemists-supplies", name: "Alchemist's Supplies", ability: "int", group: "artisan" },
  { id: "brewers-supplies", name: "Brewer's Supplies", ability: "int", group: "artisan" },
  { id: "calligraphers-supplies", name: "Calligrapher's Supplies", ability: "dex", group: "artisan" },
  { id: "carpenters-tools", name: "Carpenter's Tools", ability: "str", group: "artisan" },
  { id: "cartographers-tools", name: "Cartographer's Tools", ability: "wis", group: "artisan" },
  { id: "cobblers-tools", name: "Cobbler's Tools", ability: "dex", group: "artisan" },
  { id: "cooks-utensils", name: "Cook's Utensils", ability: "wis", group: "artisan" },
  { id: "glassblowers-tools", name: "Glassblower's Tools", ability: "int", group: "artisan" },
  { id: "jewelers-tools", name: "Jeweler's Tools", ability: "int", group: "artisan" },
  { id: "leatherworkers-tools", name: "Leatherworker's Tools", ability: "dex", group: "artisan" },
  { id: "masons-tools", name: "Mason's Tools", ability: "str", group: "artisan" },
  { id: "painters-supplies", name: "Painter's Supplies", ability: "wis", group: "artisan" },
  { id: "potters-tools", name: "Potter's Tools", ability: "int", group: "artisan" },
  { id: "smiths-tools", name: "Smith's Tools", ability: "str", group: "artisan" },
  { id: "tinkers-tools", name: "Tinker's Tools", ability: "dex", group: "artisan" },
  { id: "weavers-tools", name: "Weaver's Tools", ability: "dex", group: "artisan" },
  { id: "woodcarvers-tools", name: "Woodcarver's Tools", ability: "dex", group: "artisan" },
  // equipment/tools/other-tools
  { id: "disguise-kit", name: "Disguise Kit", ability: "cha", group: "other" },
  { id: "forgery-kit", name: "Forgery Kit", ability: "dex", group: "other" },
  { id: "herbalism-kit", name: "Herbalism Kit", ability: "int", group: "other" },
  { id: "navigators-tools", name: "Navigator's Tools", ability: "wis", group: "other" },
  { id: "poisoners-kit", name: "Poisoner's Kit", ability: "int", group: "other" },
  { id: "thieves-tools", name: "Thieves' Tools", ability: "dex", group: "other" },
  // equipment/tools/other-tools/gaming-set-varies, its variants
  { id: "dice", name: "Dice", ability: "wis", group: "game" },
  { id: "dragonchess", name: "Dragonchess", ability: "wis", group: "game" },
  { id: "playing-cards", name: "Playing Cards", ability: "wis", group: "game" },
  { id: "three-dragon-ante", name: "Three-Dragon Ante", ability: "wis", group: "game" },
  // equipment/tools/other-tools/musical-instrument-varies, its variants
  { id: "bagpipes", name: "Bagpipes", ability: "cha", group: "instrument" },
  { id: "drum", name: "Drum", ability: "cha", group: "instrument" },
  { id: "dulcimer", name: "Dulcimer", ability: "cha", group: "instrument" },
  { id: "flute", name: "Flute", ability: "cha", group: "instrument" },
  { id: "horn", name: "Horn", ability: "cha", group: "instrument" },
  { id: "lute", name: "Lute", ability: "cha", group: "instrument" },
  { id: "lyre", name: "Lyre", ability: "cha", group: "instrument" },
  { id: "pan-flute", name: "Pan Flute", ability: "cha", group: "instrument" },
  { id: "shawm", name: "Shawm", ability: "cha", group: "instrument" },
  { id: "viol", name: "Viol", ability: "cha", group: "instrument" },
] as const satisfies readonly { id: string; name: string; ability: Ability; group: "artisan" | "other" | "game" | "instrument" }[];

export type ToolId = (typeof TOOLS)[number]["id"];

/** The four kinds of tool, in the book's order, with the words a screen heads each with. */
export const TOOL_GROUPS = [
  { id: "other", name: "Kits and tools" },
  { id: "artisan", name: "Artisan's tools" },
  { id: "game", name: "Gaming sets" },
  { id: "instrument", name: "Musical instruments" },
] as const;

export function toolOf(id: string): (typeof TOOLS)[number] | undefined {
  return TOOLS.find((t) => t.id === id);
}

/** Reads a tool from its name or its id, whichever apostrophe it was written with: "Thieves’ Tools", "thieves' tools", "thieves-tools". */
export function toolFrom(text: string): ToolId | undefined {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[\s_]+/g, "-");
  return TOOLS.find((tool) => tool.id === t)?.id;
}

// ---- a sheet -----------------------------------------------------------------------

export type CreatureSize = "tiny" | "small" | "medium" | "large" | "huge" | "gargantuan";
export const CREATURE_SIZES: readonly CreatureSize[] = ["tiny", "small", "medium", "large", "huge", "gargantuan"];
/** Whether someone is Large or smaller. Someone whose sheet does not say how big they are is taken to be. */
export const largeOrSmaller = (sheet: Pick<Sheet, "size">): boolean => sheet.size !== "huge" && sheet.size !== "gargantuan";

/**
 * The Beast's form a Druid is in (src/shared/rulebook-shape.ts): the stat
 * block it is, and the saving throw and skill modifiers that stat block
 * prints, which count wherever they are higher than the Druid's own.
 */
export interface BeastShape {
  /** The stat block, by its id in the rule book. */
  id: string;
  name: string;
  saves: Record<Ability, number>;
  skills: Partial<Record<SkillId, number>>;
}

/** What the rules need to know about one person. Light keeps no class, level or hit points. */
/** Whose companion someone is, and which of those their subclass gives (rulebook-companion.ts). */
export interface CompanionOf {
  /** The person they belong to. */
  of: number;
  /** The companion's id in the subclass. */
  id: string;
  /** The Proficiency Bonus goes on every ability check, whatever it is for. */
  trained?: true;
  /** They give nobody an opening when they leave their reach. */
  flyby?: true;
}

/** Whose familiar someone is, and in which form (rulebook-familiar.ts). */
export interface FamiliarOf {
  /** The person it serves. */
  of: number;
  /** The stat block of the form it has now. */
  form: string;
  /** Called with a Druid's Wild Companion: it "disappears when you finish a Long Rest". */
  fey?: true;
  /**
   * Called by a Warlock who had Investment of the Chain Master at that casting: "When you cast Find Familiar, you
   * infuse the summoned familiar with a measure of your eldritch power" (docs/rulebook.md R92).
   */
  invested?: true;
}

/** Whose spirit someone is, and the spell that called it: one of a spell the world has of its own (docs/rulebook.md R200). */
export interface CalledOf {
  of: number;
  spell: string;
}

/** Whose half somebody is: of an ooze that came apart in a fight (docs/rulebook.md R233). Or out of whose body they rose, and at whose will (`by`; R258). */
export interface PieceOf {
  of: number;
  by?: number;
}

export interface Sheet {
  /** Set on the sheet of the new half of an ooze that came apart. The rest of it is what the other half has. */
  piece?: PieceOf;
  /** Set on the sheet of a spirit a spell called. The casting writes that sheet, and the next one writes it anew. */
  called?: CalledOf;
  /** Set on the sheet of a subclass's companion. The rest of that sheet is worked out from its holder's each time it is read. */
  companion?: CompanionOf;
  /** Set on the sheet of a familiar. The rest of that sheet is the stat block of the form it has. */
  familiar?: FamiliarOf;
  /** playing-the-game/the-six-abilities/ability-scores: from 1 to 30. */
  scores: Record<Ability, number>;
  /** playing-the-game/proficiency: +2 to +9. */
  proficiency: number;
  /** Skills they are proficient in. */
  skills: SkillId[];
  /**
   * Skills they have Expertise in, each of them also in `skills`: the
   * Proficiency Bonus counts twice (rules-glossary/rules-definitions/expertise).
   */
  expertise: SkillId[];
  /** Abilities whose saving throws they are proficient in. */
  saves: Ability[];
  /** Tools they are proficient with (equipment/tools/tool-proficiency). */
  tools: ToolId[];
  /**
   * What a fight needs to know about them: Hit Points, Armor Class and the
   * rest. Used only in a world played the Full way, and left out of a sheet
   * that says nothing about it.
   */
  vitals?: Vitals;
  /**
   * What they attack with, beyond the Unarmed Strike everyone has. Used only
   * in a world played the Full way, and left out of a sheet that has none.
   */
  attacks?: Attack[];
  /** A stat block's Multiattack, as the book prints it (src/shared/rulebook-multiattack.ts). */
  multiattack?: string;
  /** What else a stat block's Actions let it do, in the book's words: a breath, a web, a roar (src/shared/rulebook-acts.ts). Only those the app plays. */
  acts?: ActWords[];
  /**
   * The armour they wear and whether they carry a Shield
   * (src/shared/rulebook-armor.ts). Used only in a world played the Full way,
   * and left out of a sheet that does not say: nothing follows from it then.
   */
  worn?: Worn;
  /**
   * Their spellcasting: the ability they cast with, their spell slots and
   * their spells. Used only in a world played the Full way, and left out of a
   * sheet of someone who casts nothing.
   */
  casting?: Casting;
  /**
   * The always-on features of a class, a species or a stat block that change
   * a roll of theirs, by id (src/shared/rulebook-features.ts). Left out of a
   * sheet that has none.
   */
  features?: FeatureId[];
  /**
   * What they are worth as an opponent: the Challenge Rating and XP of the
   * stat block the sheet was taken from, or ones given by hand
   * (src/shared/rulebook-encounter.ts). Left out of a character's sheet.
   */
  challenge?: Challenge;
  /**
   * How big they are, when the sheet was taken from a stat block: a few things
   * work only on somebody "Large or smaller". Left out when nothing says it.
   */
  size?: CreatureSize;
  /**
   * What kind of creature they are, when the sheet was taken from a stat block or its page says: a few spells are
   * for one kind only (src/shared/rulebook-kind.ts). Left out, a character and anyone without a Challenge Rating is
   * taken as a Humanoid.
   */
  kind?: CreatureKind;
  /** A Fiend that is a demon, as its heading in the book says: a Vrock's Stunning Screech does nothing to one. */
  demon?: true;
  /**
   * What the sheet was made from by the rule book's steps: class, level,
   * background, species and each choice, kept so that they can go up a level
   * (src/shared/rulebook-levels.ts). Left out of any other sheet.
   */
  character?: Character;
  /** character-creation/level-advancement: their Experience Points. Left out of a sheet that has none. */
  experience?: number;
  /**
   * The Beast's form they are in. Only ever on a sheet as a story plays it
   * while a Wild Shape lasts: no sheet is kept with it.
   */
  shape?: BeastShape;
}

export const SCORE_MIN = 1;
export const SCORE_MAX = 30;
export const PROFICIENCY_MIN = 2;
export const PROFICIENCY_MAX = 9;

/** Someone the book calls average at everything and trained in nothing. A person with no sheet rolls as this. */
export function plainSheet(): Sheet {
  return { scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, proficiency: 2, skills: [], expertise: [], saves: [], tools: [] };
}

/** playing-the-game/the-six-abilities/ability-modifiers: 1 gives -5, 10 and 11 give 0, 30 gives +10. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** A bonus the way the book prints one: "+3", "+0", "−1". */
export function signed(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : `+${n}`;
}

// ---- how hard --------------------------------------------------------------------------

/**
 * The Typical Difficulty Classes table of playing-the-game/d20-tests/ability-checks/difficulty-class,
 * but for Medium, which is 15 in the book and 13 here by the owner's word (docs/rulebook.md R184).
 */
export const DIFFICULTIES = [
  { id: "very-easy", name: "Very easy", dc: 5 },
  { id: "easy", name: "Easy", dc: 10 },
  { id: "medium", name: "Medium", dc: 13 },
  { id: "hard", name: "Hard", dc: 20 },
  { id: "very-hard", name: "Very hard", dc: 25 },
  { id: "nearly-impossible", name: "Nearly impossible", dc: 30 },
] as const;

const MEDIUM_IN_THE_BOOK = 15;

export const DC_MIN = 1;
export const DC_MAX = 40;

/** The number to reach, from one of the table's names or from a number. */
export function difficultyFrom(text: string): number | undefined {
  const t = text.trim().toLowerCase().replace(/[\s_]+/g, "-");
  const named = DIFFICULTIES.find((d) => d.id === t);
  if (named) return named.dc;
  if (!/^\d{1,2}$/.test(t)) return undefined;
  const n = Number(t);
  return n >= DC_MIN && n <= DC_MAX ? n : undefined;
}

/**
 * The difficulty in a request the narrator wrote. It is told to write one of
 * the table's names, and now and then a narrator writes "hard (20)" or "DC 20"
 * instead: each still says one thing, so it is read. Words that are not on the
 * table, or a name and a number that disagree, are not read at all: a request
 * is never guessed at.
 */
export function askedDifficulty(text: string): number | undefined {
  const plain = difficultyFrom(text);
  if (plain !== undefined) return plain;
  const numbers = text.match(/\d+/g) ?? [];
  if (numbers.length > 1) return undefined;
  const words = text
    .replace(/\bdc(?![a-z])/gi, " ")
    .replace(/[^a-z\s_-]/gi, " ")
    .trim();
  const byName = words === "" ? undefined : difficultyFrom(words);
  if (words !== "" && byName === undefined) return undefined;
  const byNumber = numbers[0] === undefined ? undefined : difficultyFrom(numbers[0]);
  if (numbers[0] !== undefined && byNumber === undefined) return undefined;
  // "medium (15)" is the book's own pair, which a narrator may know by heart. It is medium all the same.
  if (byName !== undefined && byNumber === MEDIUM_IN_THE_BOOK && byName === difficultyFrom("medium")) return byName;
  if (byName !== undefined && byNumber !== undefined) return byName === byNumber ? byName : undefined;
  return byName ?? byNumber;
}

/** "hard (20)" for a number on the table, the number alone otherwise. */
export function difficultyWords(dc: number): string {
  const named = DIFFICULTIES.find((d) => d.dc === dc);
  return named ? `${named.name.toLowerCase()} (${dc})` : String(dc);
}

// ---- the book's conditions -------------------------------------------------------------

/**
 * What one of the book's conditions does to a roll in Light. Only what the
 * book says about ability checks, saving throws and d20 rolls in general is
 * here: Light has no attacks, speed or turns, so the rest of each condition
 * reaches the story as the card's own words and not through the dice.
 */
export interface BookEffect {
  /** Disadvantage on ability checks: always, or only while what they fear is in sight. */
  checks?: "disadvantage" | "disadvantage-in-sight";
  /** Disadvantage on saving throws with these abilities. */
  savesWorse?: readonly Ability[];
  /** Saving throws with these abilities fail without a roll. */
  savesFail?: readonly Ability[];
  /** An ability check that needs this sense fails without a roll. */
  failsNeeding?: "sight" | "hearing";
  /** Taken off every d20 roll, once for each level of the condition. */
  offPerLevel?: number;
}

/**
 * The fifteen conditions of rules-glossary/rules-definitions (each "<name>-condition"),
 * by name in small letters, with what each does to a roll. One with nothing
 * beside it changes no check or saving throw.
 */
export const BOOK_EFFECTS: Record<string, BookEffect> = {
  blinded: { failsNeeding: "sight" },
  charmed: {},
  deafened: { failsNeeding: "hearing" },
  exhaustion: { offPerLevel: 2 },
  frightened: { checks: "disadvantage-in-sight" },
  grappled: {},
  incapacitated: {},
  invisible: {},
  paralyzed: { savesFail: ["str", "dex"] },
  petrified: { savesFail: ["str", "dex"] },
  poisoned: { checks: "disadvantage" },
  prone: {},
  restrained: { savesWorse: ["dex"] },
  stunned: { savesFail: ["str", "dex"] },
  unconscious: { savesFail: ["str", "dex"] },
};

/** The most levels of Exhaustion a card may carry. At six the book says you die, which Light does not decide. */
export const EXHAUSTION_MAX = 5;

/**
 * Which of the book's conditions a condition's name is, and at what level.
 * "Poisoned" is poisoned; "Exhaustion 3" is exhaustion at level 3. Any other
 * name is no condition of the book's and changes no roll.
 */
export function bookCondition(name: string): { key: string; level: number } | undefined {
  const m = /^([a-z]+)(?:\s+(?:level\s+)?(\d))?$/i.exec(name.trim());
  const key = m?.[1]?.toLowerCase() ?? "";
  if (!(key in BOOK_EFFECTS)) return undefined;
  if (m?.[2] !== undefined && key !== "exhaustion") return undefined;
  const level = key === "exhaustion" ? Math.min(EXHAUSTION_MAX, Math.max(1, Number(m?.[2] ?? 1))) : 1;
  return { key, level };
}

/** rules-glossary/rules-definitions/exhaustion-condition: "Your Speed is reduced by a number of feet equal to 5 times your Exhaustion level." */
export const EXHAUSTION_SLOWS = 5;

/**
 * The feet Exhaustion takes off somebody's Speed, from the names of the conditions that count on them. "This condition
 * is cumulative": the levels of two cards count together, as they do for a roll (docs/rulebook.md R126).
 */
export function tiredFeet(names: readonly string[]): number {
  let level = 0;
  for (const name of names) {
    const read = bookCondition(name);
    if (read?.key === "exhaustion") level += read.level;
  }
  return level * EXHAUSTION_SLOWS;
}

/** The same in a few words, for the fight's screen beside what is left of a turn. */
export const tiredWords = (feet: number): string => `Exhaustion: ${feet} feet off their Speed`;

/**
 * What Exhaustion does to somebody's Speed, for the screens of the cards in a world played the Full way, where the app
 * counts Speed: of a card at its level, or of the condition before a level is chosen.
 */
export const tiredSpeed = (level?: number): string =>
  level === undefined ? `Their Speed is ${EXHAUSTION_SLOWS} feet less for each level.` : `Their Speed is ${level * EXHAUSTION_SLOWS} feet less: ${EXHAUSTION_SLOWS} for each level.`;

/**
 * The fifteen as cards a person can be given. The names are the book's. The
 * words are this app's: each condition written as what the person cannot do,
 * because that is the form the narrator is told a condition in.
 */
export const BOOK_CONDITIONS: readonly ConditionCard[] = [
  { name: "Blinded", rank: "body", must: "", cant: "See anything", endsWhen: "Their sight comes back", changes: "" },
  { name: "Charmed", rank: "drive", must: "", cant: "Attack or harm the one who charmed them", endsWhen: "The charm wears off or is broken", changes: "" },
  { name: "Deafened", rank: "body", must: "", cant: "Hear anything", endsWhen: "Their hearing comes back", changes: "" },
  { name: "Exhaustion", rank: "body", must: "", cant: "Keep up their usual pace or effort", endsWhen: "They have rested a full night for each level of it", changes: "" },
  { name: "Frightened", rank: "danger", must: "", cant: "Willingly move closer to what frightens them", endsWhen: "What frightens them is gone, or the fear wears off", changes: "" },
  { name: "Grappled", rank: "body", must: "", cant: "Move away from whoever is holding them", endsWhen: "They break free or are let go", changes: "" },
  { name: "Incapacitated", rank: "body", must: "", cant: "Act or speak", endsWhen: "Whatever caused it ends", changes: "" },
  { name: "Invisible", rank: "body", must: "", cant: "Be seen by anyone with no special way of seeing them", endsWhen: "Whatever hides them ends", changes: "" },
  { name: "Paralyzed", rank: "body", must: "", cant: "Move, act or speak", endsWhen: "The paralysis ends", changes: "" },
  { name: "Petrified", rank: "body", must: "", cant: "Move, act or speak: they have been turned to stone", endsWhen: "They are turned back", changes: "" },
  { name: "Poisoned", rank: "body", must: "", cant: "Do anything that takes effort as well as they usually would", endsWhen: "The poison runs its course or is cured", changes: "" },
  { name: "Prone", rank: "body", must: "", cant: "Do more than crawl until they get up", endsWhen: "They get back on their feet", changes: "" },
  { name: "Restrained", rank: "body", must: "", cant: "Move from where they are held", endsWhen: "They are freed", changes: "" },
  { name: "Stunned", rank: "body", must: "", cant: "Act or speak", endsWhen: "The stun passes", changes: "" },
  { name: "Unconscious", rank: "body", must: "", cant: "Move, act, speak or notice anything around them", endsWhen: "They wake", changes: "" },
];

/** What each of the fifteen does to rolls, in a sentence, for the screen. Empty for one that changes none in Light. */
export function effectWords(key: string): string {
  const e = BOOK_EFFECTS[key];
  if (!e) return "";
  const bits: string[] = [];
  const list = (abilities: readonly Ability[]): string => abilities.map((a) => ABILITY_NAME[a]).join(" and ");
  if (e.checks === "disadvantage") bits.push("Disadvantage on ability checks.");
  if (e.checks === "disadvantage-in-sight") bits.push("Disadvantage on ability checks while what they fear is in sight.");
  if (e.savesWorse) bits.push(`Disadvantage on ${list(e.savesWorse)} saving throws.`);
  if (e.savesFail) bits.push(`${list(e.savesFail)} saving throws fail without a roll.`);
  if (e.failsNeeding) bits.push(`An ability check that needs ${e.failsNeeding} fails without a roll.`);
  if (e.offPerLevel) bits.push(`Every d20 roll is ${e.offPerLevel} lower for each level.`);
  return bits.join(" ");
}

// ---- one check ---------------------------------------------------------------------------

export type CheckKind = "check" | "save";

/** What is asked of the dice. */
export interface CheckInput {
  /** Who rolls. */
  personId: number;
  /** An ability check, or a saving throw. */
  kind: CheckKind;
  ability: Ability;
  /** The skill it calls on, for an ability check. Empty for none. */
  skill: SkillId | "";
  /** The tool it is made with, for an ability check. Empty or left out for none. */
  tool?: ToolId | "";
  /** The number to reach. */
  dc: number;
  /** Whoever asked says the moment favours them, or goes against them. */
  advantage: boolean;
  disadvantage: boolean;
  /** For someone Blinded or Deafened: whether this takes the sense they are without. */
  needsSight: boolean;
  needsHearing: boolean;
  /** For someone Frightened: what they fear is out of sight, so it does not weigh on this roll. */
  fearOutOfSight: boolean;
  /**
   * The book's conditions the roll is made to avoid or to end, by key:
   * "frightened". Left out or empty for a roll that is against none of them.
   * A Halfling's Brave, an Elf's Fey Ancestry and the like read it.
   */
  against?: string[];
  /** What the roll is for, in a few words. */
  label: string;
  /** The narrator's request this answers, if any. */
  askId: number | null;
}

export type RollMode = "normal" | "advantage" | "disadvantage";

/** One check as it came out, kept with the dice line it made. */
export interface CheckRoll {
  personId: number;
  /** Their name when they rolled. */
  who: string;
  kind: CheckKind;
  ability: Ability;
  skill: SkillId | "";
  /** The tool it was made with. Left out of a roll made before tools were kept. */
  tool?: ToolId | "";
  dc: number;
  /** The d20s thrown, in order. Two when the roll had Advantage or Disadvantage, none when it failed without a roll. */
  dice: number[];
  mode: RollMode;
  /** From the ability's score. */
  modifier: number;
  /** Their Proficiency Bonus if it counted (for the skill, the tool or the saving throw), twice over with Expertise, otherwise 0. */
  proficiency: number;
  /** What Exhaustion took off. 0 or more. */
  penalty: number;
  success: boolean;
  /** Each thing that changed the roll, in plain words, for the screen. Never sent to the narrator. */
  because: string[];
  askId: number | null;
  /** The conditions it was made to avoid or to end, by key. Left out of a roll against none. */
  against?: string[];
  /**
   * It is the saving throw something left on them asks for again as their turn ends: who did that, and with what
   * (src/server/rulebook/lasting.ts). Made again to mend it, the line lifts what it lifted, and the turn that passes
   * again does not ask for it a second time.
   */
  due?: { by: number; source: string };
  /** Whose doing the damage in this line is, where the saving throw was made on the way into their spell's area (src/server/rulebook/area.ts). */
  dealer?: number;
}

/**
 * The species traits that give Advantage on a roll against one condition
 * (character-origins/character-species/species-descriptions): "You have
 * Advantage on saving throws you make to avoid or end the Frightened
 * condition" (a Halfling's Brave), the same of the Charmed condition (an
 * Elf's Fey Ancestry) and of the Poisoned condition (a Dwarf's Dwarven
 * Resilience), and "Advantage on any ability check you make to end the
 * Grappled condition" (a Goliath's Powerful Build).
 */
export const AGAINST_FEATURES = [
  { feature: "brave", name: "Brave", key: "frightened", condition: "Frightened", kind: "save" },
  { feature: "fey-ancestry", name: "Fey Ancestry", key: "charmed", condition: "Charmed", kind: "save" },
  { feature: "dwarven-resilience", name: "Dwarven Resilience", key: "poisoned", condition: "Poisoned", kind: "save" },
  { feature: "powerful-build", name: "Powerful Build", key: "grappled", condition: "Grappled", kind: "check" },
] as const satisfies readonly { feature: FeatureId; name: string; key: string; condition: string; kind: CheckKind }[];

/** "a saving throw to avoid or end the Frightened condition", "an ability check to end the Grappled condition". */
export function againstRoll(f: { condition: string; kind: CheckKind }): string {
  return f.kind === "save" ? `a saving throw to avoid or end the ${f.condition} condition` : `an ability check to end the ${f.condition} condition`;
}

/** The ones a sheet has for a kind of roll: what a screen offers to tick. */
export function againstFor(sheet: Pick<Sheet, "features">, kind: CheckKind): (typeof AGAINST_FEATURES)[number][] {
  return AGAINST_FEATURES.filter((f) => f.kind === kind && hasFeature(sheet.features, f.feature));
}

/** One thing a roll's form offers to tick: the roll is against this condition, and why that gives Advantage. */
export interface AgainstEdge {
  key: string;
  condition: string;
  kind: CheckKind;
  name: string;
}

/**
 * What a roll's form offers to tick for someone: what their species gives them against a condition, and what a spell
 * left on them for it (Protection from Poison; "braced", src/shared/rulebook-lasting.ts). Each condition once.
 */
export function againstNow(sheet: Pick<Sheet, "features">, kind: CheckKind, lasting: readonly Given[], personId: number): AgainstEdge[] {
  const out: AgainstEdge[] = againstFor(sheet, kind).map((f) => ({ key: f.key, condition: f.condition, kind: f.kind, name: f.name }));
  if (kind !== "save") return out;
  for (const g of lasting) {
    if (g.what !== "braced" || g.personId !== personId || !g.against || out.some((o) => o.key === g.against)) continue;
    const condition = BOOK_CONDITIONS.find((c) => c.name.toLowerCase() === g.against)?.name;
    if (condition) out.push({ key: g.against, condition, kind: "save", name: g.source });
  }
  return out;
}

/** The most conditions one roll is against at once. */
export const AGAINST_MOST = 3;

/** What a roll is against, put in shape as it comes from outside: the book's conditions by key, each once. Anything else is dropped. */
export function readAgainst(raw: unknown): string[] {
  const list = typeof raw === "string" ? raw.split(/[,/]|\bor\b|\band\b/i) : Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  for (const one of list) {
    const key = typeof one === "string" ? bookCondition(one.replace(/\b(?:the|being|conditions?)\b/gi, " "))?.key : undefined;
    if (key && !out.includes(key) && out.length < AGAINST_MOST) out.push(key);
  }
  return out;
}

/** "the Frightened condition", "the Charmed or Frightened condition": what a roll is against, for a line. Empty for none. */
export function againstWords(against: readonly string[] | undefined): string {
  const names = (against ?? []).map((key) => BOOK_CONDITIONS.find((c) => c.name.toLowerCase() === key)?.name ?? "").filter((n) => n !== "");
  if (names.length === 0) return "";
  return `the ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`} condition`;
}

/** What a check works out to before any die is thrown. */
/** What a Rakshasa's Greater Magic Resistance makes of a saving throw against a spell. */
const SPELL_PROOF_SAVE = "Greater Magic Resistance: it succeeds against any spell.";

export interface CheckPlan {
  modifier: number;
  /** The Proficiency Bonus as it counts for this roll: 0, once, or twice with Expertise. */
  proficiency: number;
  /** Whether Expertise doubled it. */
  expert: boolean;
  /** Whether it counts because of the tool alone: proficient with the tool, and not in a skill named with it. */
  byTool: boolean;
  penalty: number;
  mode: RollMode;
  /** Set when the roll fails whatever the die would say: the reason, in words. */
  fails: string;
  /** Set when it succeeds without a die, whatever would have it fail: the reason, in words. */
  succeeds?: string;
  because: string[];
  /** Jack of All Trades: the Proficiency Bonus counts by half here. */
  jack: boolean;
  /** Added to the total besides: the Aura of Protection's bonus to a saving throw. */
  extra: number;
  /** Reliable Talent: the lowest the d20 counts as. 0 for no floor. */
  floor: number;
  /** What gives it. */
  floorName?: string;
  /** Indomitable Might: the lowest the total counts as. 0 for none. */
  least: number;
  /** Luck: a 1 on the d20 is rolled again. */
  lucky: boolean;
  /** The conditions the roll is made to avoid or to end, by key. Left out of a roll against none. */
  against?: readonly string[];
  /** Something gives it Disadvantage, whether or not Advantage cancels that: what a new roll "with Advantage" must know (rulebook-mend.ts). */
  worse?: true;
}

/**
 * How likely a planned roll is to succeed against a DC, from 0 to 1. A
 * Halfling's Luck is left out: it helps every way of making the roll alike.
 */
export function chanceOf(plan: CheckPlan, dc: number): number {
  if (plan.succeeds) return 1;
  if (plan.fails) return 0;
  const single = { ...plan, mode: "normal" as const, lucky: false };
  const one = Array.from({ length: 20 }, (_, i) => i + 1).filter((n) => throwCheck(single, dc, () => n).success).length / 20;
  return plan.mode === "advantage" ? 1 - (1 - one) ** 2 : plan.mode === "disadvantage" ? one * one : one;
}

/**
 * A check as it is made: as it was asked for, or with Strength when a raging
 * Barbarian's Primal Knowledge allows that and it gives the better chance
 * against this DC (src/shared/rulebook-rage.ts). The book makes it a choice
 * ("you can make it as a Strength check"); the app takes whichever is more
 * likely to succeed, and says so when that is Strength. With Strength the
 * Rage's own Advantage on Strength checks counts too.
 */
export function planCheckBest(sheet: Sheet, conditionNames: readonly string[], input: Parameters<typeof planCheck>[2], dc: number): { plan: CheckPlan; ability: Ability } {
  const plan = planCheck(sheet, conditionNames, input);
  if (!primalFits(input.raging === true, hasFeature(sheet.features, "primal-knowledge"), input.kind, input.skill, input.ability)) return { plan, ability: input.ability };
  const strong = planCheck(sheet, conditionNames, { ...input, ability: "str" });
  if (chanceOf(strong, dc) <= chanceOf(plan, dc)) return { plan, ability: input.ability };
  return { plan: { ...strong, because: [...strong.because, primalWhy(ABILITY_NAME[input.ability])] }, ability: "str" };
}

/** Incapacitated itself, and the conditions whose own text says "You have the Incapacitated condition". */
export const INCAPACITATING: ReadonlySet<string> = new Set(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]);

export function incapacitated(conditionNames: readonly string[]): boolean {
  return conditionNames.some((name) => INCAPACITATING.has(bookCondition(name)?.key ?? ""));
}

/** What helps a roll besides the sheet and the conditions, each with why. */
export interface RollLean {
  better: string[];
  worse: string[];
  extra: { amount: number; why: string }[];
  /** A lower number on the die counts as this. */
  floor?: { at: number; name: string };
}

/**
 * Works out one check from a sheet and the names of the conditions the person
 * is under. The steps are those of playing-the-game/d20-tests: the ability's
 * modifier, the Proficiency Bonus if they are proficient (twice over for a
 * skill they have Expertise in), then Advantage and Disadvantage, which cancel
 * when a roll has both, however many of each
 * (playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack).
 *
 * A check made with a tool (equipment/tools/tool-proficiency): proficiency
 * with the tool adds the bonus, and proficiency in the skill used with it as
 * well gives Advantage too. The bonus is still added once only
 * (playing-the-game/proficiency/the-bonus-doesnt-stack).
 */
export function planCheck(
  sheet: Sheet,
  conditionNames: readonly string[],
  input: Pick<CheckInput, "kind" | "ability" | "skill" | "tool" | "advantage" | "disadvantage" | "needsSight" | "needsHearing" | "fearOutOfSight"> & {
    /** A saving throw against a spell, which Magic Resistance has Advantage on. */
    againstSpell?: boolean;
    /** Their Rage is on: "You have Advantage on Strength checks and Strength saving throws" (classes/barbarian/barbarian-class-features/level-1-rage). */
    raging?: boolean;
    /** The conditions the roll is made to avoid or to end, by key. */
    against?: readonly string[];
    /** A Goliath's Large Form is on: "you have Advantage on Strength checks" (character-origins/character-species/species-descriptions/goliath). */
    large?: boolean;
    /** The world is played Light, which keeps nothing of what is worn: armour changes no roll there. */
    unworn?: boolean;
    /** What else helps the roll now. */
    lean?: RollLean;
  },
): CheckPlan {
  const because: string[] = [];
  const modifier = abilityModifier(sheet.scores[input.ability]);
  const inSkill = input.kind === "check" && input.skill !== "" && sheet.skills.includes(input.skill);
  const withTool = input.kind === "check" && !!input.tool && sheet.tools.includes(input.tool);
  const proficient = input.kind === "save" ? sheet.saves.includes(input.ability) : inSkill || withTool || sheet.companion?.trained === true;
  const expert = inSkill && input.skill !== "" && sheet.expertise.includes(input.skill);
  let proficiency = proficient ? sheet.proficiency * (expert ? 2 : 1) : 0;
  const both = inSkill && withTool;
  let better = input.advantage || both;
  let worse = input.disadvantage;
  let penalty = 0;
  let fails = "";
  for (const name of conditionNames) {
    const found = bookCondition(name);
    if (!found) continue;
    const e = BOOK_EFFECTS[found.key] ?? {};
    const shown = name.trim();
    if (input.kind === "check") {
      if (e.checks === "disadvantage" || (e.checks === "disadvantage-in-sight" && !input.fearOutOfSight)) {
        worse = true;
        because.push(`${shown}: Disadvantage.`);
      }
      if ((e.failsNeeding === "sight" && input.needsSight) || (e.failsNeeding === "hearing" && input.needsHearing)) {
        fails ||= `${shown}: this needs ${e.failsNeeding}, so it fails without a roll.`;
      }
    } else {
      if (e.savesWorse?.includes(input.ability)) {
        worse = true;
        because.push(`${shown}: Disadvantage.`);
      }
      if (e.savesFail?.includes(input.ability)) fails ||= `${shown}: this saving throw fails without a roll.`;
    }
    if (e.offPerLevel) {
      penalty += e.offPerLevel * found.level;
      because.push(`${shown}: ${e.offPerLevel * found.level} off the roll.`);
    }
  }
  // What they wear (src/shared/rulebook-armor.ts): "If you wear Light, Medium, or Heavy armor and lack training with
  // it, you have Disadvantage on any D20 Test that involves Strength or Dexterity", and "the wearer has Disadvantage
  // on Dexterity (Stealth) checks" where the armour's line says so.
  const armor = input.unworn ? null : hindersOf(sheet);
  if (armor?.untrained && strOrDex(input.ability)) {
    worse = true;
    because.push(`${armor.untrained}: Disadvantage on every roll made with Strength or Dexterity.`);
  }
  if (armor?.stealth && input.kind === "check" && input.skill === "stealth" && input.ability === "dex") {
    worse = true;
    because.push(armor.stealth);
  }
  // The features on the sheet that are always on (src/shared/rulebook-features.ts). Each line is its sentence in the book.
  const has = (id: FeatureId): boolean => hasFeature(sheet.features, id);
  const against = input.against ?? [];
  const helpless = incapacitated(conditionNames);
  let jack = false;
  let extra = 0;
  let floor = 0;
  let floorName = "Reliable Talent";
  let least = 0;
  if (input.kind === "check") {
    // "any ability check you make that uses a skill proficiency you lack and that doesn't otherwise use your Proficiency Bonus"
    const half = Math.floor(sheet.proficiency / 2);
    if (has("jack-of-all-trades") && input.skill !== "" && !proficient && half > 0) {
      jack = true;
      proficiency = half;
      because.push(`Jack of All Trades: half the Proficiency Bonus, ${signed(half)}.`);
    }
    // "an ability check that uses one of your skill or tool proficiencies"
    if (has("reliable-talent") && proficient) {
      floor = 10;
      because.push("Reliable Talent: a 9 or lower on the die counts as 10.");
    }
    if (has("remarkable-athlete") && input.ability === "str" && input.skill === "athletics") {
      better = true;
      because.push("Remarkable Athlete: Advantage.");
    }
    // A Cleric's Thaumaturge and a Druid's Magician: "a bonus to your Intelligence (Arcana or Religion) checks. The
    // bonus equals your Wisdom modifier (minimum of +1)", and the same for Arcana or Nature.
    for (const [id, name, other] of [["thaumaturge", "Thaumaturge", "religion"], ["magician", "Magician", "nature"]] as const) {
      if (has(id) && input.ability === "int" && (input.skill === "arcana" || input.skill === other)) {
        extra = Math.max(1, abilityModifier(sheet.scores.wis));
        because.push(`${name}: ${signed(extra)}.`);
      }
    }
  } else {
    // "Advantage on Dexterity saving throws unless you have the Incapacitated condition"
    if (has("danger-sense") && input.ability === "dex" && !helpless) {
      better = true;
      because.push("Danger Sense: Advantage.");
    }
    if (has("gnomish-cunning") && (input.ability === "int" || input.ability === "wis" || input.ability === "cha")) {
      better = true;
      because.push("Gnomish Cunning: Advantage.");
    }
    if (has("magic-resistance") && input.againstSpell) {
      better = true;
      because.push("Magic Resistance: Advantage against a spell.");
    }
    // "a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1)"; "inactive while you have the Incapacitated condition"
    if (has("aura-of-protection") && !helpless) {
      extra = Math.max(1, abilityModifier(sheet.scores.cha));
      because.push(`Aura of Protection: ${signed(extra)}.`);
    }
  }
  if (input.raging && input.ability === "str") {
    better = true;
    because.push("Rage: Advantage.");
  }
  // A Halfling's Brave, an Elf's Fey Ancestry, a Dwarf's resilience and a Goliath's Powerful Build.
  for (const f of AGAINST_FEATURES) {
    if (f.kind === input.kind && has(f.feature) && against.includes(f.key)) {
      better = true;
      because.push(`${f.name}: Advantage on ${againstRoll(f)}.`);
    }
  }
  if (input.large && input.kind === "check" && input.ability === "str") {
    better = true;
    because.push("Large Form: Advantage on a Strength check.");
  }
  // classes/druid/druid-class-features/level-2-wild-shape: "If a skill or saving throw modifier in the Beast's stat
  // block is higher than yours, use the one in the stat block." A skill's modifier there is for the ability the skill goes with.
  const printed = !sheet.shape ? undefined : input.kind === "save" ? sheet.shape.saves[input.ability] : input.skill !== "" && skillOf(input.skill)?.ability === input.ability ? sheet.shape.skills[input.skill] : undefined;
  if (sheet.shape && printed !== undefined && printed > modifier + proficiency) {
    extra += printed - (modifier + proficiency);
    because.push(`The ${sheet.shape.name}'s stat block has this at ${signed(printed)}, higher than their own ${signed(modifier + proficiency)}: the stat block's counts.`);
  }
  if (input.lean) {
    if (input.lean.better.length > 0) better = true;
    if (input.lean.worse.length > 0) worse = true;
    because.push(...input.lean.better, ...input.lean.worse);
    for (const e of input.lean.extra) {
      extra += e.amount;
      because.push(e.why);
    }
    if (input.lean.floor && input.lean.floor.at > floor) {
      floor = input.lean.floor.at;
      floorName = input.lean.floor.name;
      because.push(`${floorName}: a ${floor - 1} or lower on the die counts as ${floor}.`);
    }
  }
  // "If your total for a Strength check or Strength saving throw is less than your Strength score"
  if (has("indomitable-might") && input.ability === "str") {
    least = sheet.scores.str;
    because.push(`Indomitable Might: a total under their Strength score counts as ${least}.`);
  }
  if (both) because.unshift("Proficient with the tool and in the skill: Advantage.");
  if (input.advantage) because.unshift("Advantage, as asked.");
  if (input.disadvantage) because.unshift("Disadvantage, as asked.");
  const mode: RollMode = better && worse ? "normal" : better ? "advantage" : worse ? "disadvantage" : "normal";
  if (better && worse) because.push("Advantage and Disadvantage cancel: one die.");
  // monsters-a-z/rakshasa: "The rakshasa automatically succeeds on saving throws against spells". A trait goes before the
  // rule of a condition (playing-the-game/rhythm-of-play, the box on exceptions).
  const succeeds = has("greater-magic-resistance") && input.againstSpell ? SPELL_PROOF_SAVE : "";
  if (succeeds) fails = "";
  if (succeeds || fails) because.push(succeeds || fails);
  return {
    ...(succeeds ? { succeeds } : {}),
    modifier,
    proficiency,
    expert,
    byTool: withTool && !inSkill,
    penalty,
    mode,
    fails,
    because,
    jack,
    extra,
    floor,
    ...(floor > 0 ? { floorName } : {}),
    least,
    lucky: has("luck"),
    ...(against.length > 0 ? { against } : {}),
    ...(worse ? { worse: true as const } : {}),
  };
}

/**
 * Throws the dice a plan calls for and says how it came out. `d20` is handed
 * in, so that the server's die is the only one ever thrown. A total that
 * equals the number to reach succeeds (playing-the-game/d20-tests). A 20 or a
 * 1 on the die means nothing special here: the book gives those a meaning for
 * attack rolls only.
 */
export function throwCheck(plan: CheckPlan, dc: number, d20: () => number): { dice: number[]; used: number; total: number; success: boolean; notes: string[] } {
  if (plan.succeeds || plan.fails) return { dice: [], used: 0, total: 0, success: !!plan.succeeds, notes: [] };
  // What a feature did once the dice were down, each in a line for the screen.
  const notes: string[] = [];
  const die = withLuck(d20, plan.lucky, notes);
  const dice = plan.mode === "normal" ? [die()] : [die(), die()];
  let used = plan.mode === "advantage" ? Math.max(...dice) : plan.mode === "disadvantage" ? Math.min(...dice) : dice[0]!;
  if (plan.floor > 0 && used < plan.floor) {
    notes.push(`${plan.floorName ?? "Reliable Talent"}: the ${used} on the die counts as ${plan.floor}.`);
    used = plan.floor;
  }
  let total = used + plan.modifier + plan.proficiency + plan.extra - plan.penalty;
  if (plan.least > 0 && total < plan.least) {
    notes.push(`Indomitable Might: the total of ${total} counts as ${plan.least}.`);
    total = plan.least;
  }
  return { dice, used, total, success: total >= dc, notes };
}

/** "Dexterity (Stealth)", "Constitution", "Dexterity (Sleight of Hand) with Thieves' Tools". */
export function checkName(ability: Ability, skill: SkillId | "", tool: ToolId | "" = ""): string {
  const s = skill ? skillOf(skill) : undefined;
  const t = tool ? toolOf(tool) : undefined;
  return `${s ? `${ABILITY_NAME[ability]} (${s.name})` : ABILITY_NAME[ability]}${t ? ` with ${t.name}` : ""}`;
}

// ---- the narrator asks ---------------------------------------------------------------------

/** A roll the narrator asked for, waiting for the player to throw it or wave it away. */
export interface CheckAsk {
  id: number;
  personId: number;
  kind: CheckKind;
  ability: Ability;
  skill: SkillId | "";
  /** The tool it is to be made with, if the narrator named one. */
  tool?: ToolId | "";
  dc: number;
  needsSight: boolean;
  needsHearing: boolean;
  /** What it is for, in the narrator's few words. */
  why: string;
  /** The conditions the narrator said it is made to avoid or to end, by key. Left out when it named none. */
  against?: string[];
  /** The way the narrator said the moment leans, and why. Left out when it leans neither way. */
  edge?: "advantage" | "disadvantage";
  because?: string;
  /** It cannot be waved away: the story waits for it (docs/rulebook.md R152). */
  must?: true;
}

const CHECK_TAG = /<check\b[^>]*?(?:\/>|>[\s\S]*?<\/check\s*>)/gi;
/** A request the narrator has begun and not finished, at the very end of what it has written so far. */
const HALF_TAG = /<(?:c(?:h(?:e(?:c(?:k(?:\b[\s\S]*)?)?)?)?)?)?$/i;

/** A reply without any request for a roll in it, finished or half written. */
export function withoutCheckTag(text: string): string {
  return text.replace(CHECK_TAG, "").replace(HALF_TAG, "").trimEnd();
}

/** What the narrator's request says, before anyone has checked that it can be rolled. */
export interface RawAsk {
  who: string;
  kind: CheckKind;
  ability: Ability;
  skill: SkillId | "";
  tool: ToolId | "";
  dc: number;
  needsSight: boolean;
  needsHearing: boolean;
  why: string;
  against?: string[];
  edge?: "advantage" | "disadvantage";
  because?: string;
}

/**
 * Reads the last request for a roll in a reply:
 *
 *   <check ability="Dexterity" skill="Stealth" difficulty="hard">crossing the yard unseen</check>
 *
 * Answers nothing when there is none, or when it names no ability or no
 * difficulty the book knows: a request that cannot be read is not guessed at.
 */
export function readCheckTag(text: string): RawAsk | undefined {
  const tag = [...text.matchAll(CHECK_TAG)].at(-1)?.[0];
  if (!tag) return undefined;
  const open = /^<check\b([^>]*?)\/?>/i.exec(tag)?.[1] ?? "";
  const attrs = new Map<string, string>();
  for (const m of open.matchAll(/([a-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) attrs.set((m[1] ?? "").toLowerCase(), (m[2] ?? m[3] ?? "").trim());
  const ability = abilityFrom(attrs.get("ability") ?? "");
  const dc = askedDifficulty(attrs.get("difficulty") ?? attrs.get("dc") ?? "");
  if (!ability || dc === undefined) return undefined;
  const save = /^(yes|true|1)$/i.test(attrs.get("save") ?? "");
  const skill = save ? undefined : skillFrom(attrs.get("skill") ?? "");
  const tool = save ? undefined : toolFrom(attrs.get("tool") ?? "");
  const needs = (attrs.get("needs") ?? "").toLowerCase();
  const inside = /^<check\b[^>]*>([\s\S]*?)<\/check\s*>$/i.exec(tag)?.[1] ?? attrs.get("for") ?? "";
  const edge = (attrs.get("edge") ?? "").toLowerCase();
  const because = (attrs.get("because") ?? "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "").slice(0, 120);
  return {
    who: attrs.get("who") ?? "",
    kind: save ? "save" : "check",
    ability,
    skill: skill ?? "",
    tool: tool ?? "",
    dc,
    needsSight: needs.includes("sight"),
    needsHearing: needs.includes("hearing"),
    why: inside.replace(/\s+/g, " ").trim().slice(0, 160),
    ...(readAgainst(attrs.get("against") ?? "").length > 0 ? { against: readAgainst(attrs.get("against") ?? "") } : {}),
    ...(edge === "advantage" || edge === "disadvantage" ? { edge, ...(because ? { because } : {}) } : {}),
  };
}

// ---- what the play screen is told ---------------------------------------------------------------

/** The rule book's part of a story's state. Not sent at all while the world's switch is off. */
export interface RulebookPlay {
  mode: Exclude<RulebookMode, "off">;
  narratorAsks: boolean;
  /** The sheet of everyone who has one, by person id. Anyone else rolls as plainSheet(). */
  sheets: Record<number, Sheet>;
  /**
   * For everyone in the scene who is under one of the book's conditions: the
   * names of those that count for their rolls in this story. Never a sealed one.
   */
  counted: Record<number, string[]>;
  /**
   * Which of those are cards: given by hand or read from the story, and lasting until they are ended. The others are
   * what a line of a fight left on somebody, which the fight's screen draws from the lines (docs/rulebook.md R127).
   * Left out when nobody in the scene is under one.
   */
  carded?: Record<number, string[]>;
  /** A roll the narrator asked for in the latest reply, still unanswered. */
  ask: CheckAsk | null;
  /**
   * The line of a roll the narrator called for that failed and can still be
   * helped: the narrator goes on once it is mended, thrown again or let stand.
   */
  owed?: number;
  /** In a world played the Full way: how everyone in the scene stands, the player's own character first. */
  standing?: StandingView[];
  /** In a world played the Full way: whether the dice may kill the player's own character. */
  ownMayDie?: boolean;
  /** In a world played the Full way: whether the others on the player's side take their turns by themselves. */
  partyActs?: boolean;
  /**
  /** In a world played the Full way: an enemy within 5 feet makes no ranged attack worse. */
  shotsFree?: true;
  /** In a world played the Full way: the fight that is on, or null. */
  fight?: FightState | null;
  /** In a world played the Full way: the map the fight is on, with everyone's place, or null for a fight on none. */
  map?: MapView | null;
  /** The ready-made ground the world's last fight was on, or "" for none: what the next one is offered. */
  lastGround?: string;
  /** The maps the world has of its own (src/shared/rulebook-own-ground.ts). */
  grounds?: OwnGround[];
  /** In a world played the Full way: a fight the narrator called in the latest reply that has not begun, or null. */
  fightCall?: FightCall | null;
  /** In a world played the Full way: the side each person was last on in any fight of the world. */
  sides?: Record<number, Side>;
  /** What everyone in the scene carries, the player's own character first. */
  goods?: GoodsView[];
  /** What the latest reply says changed hands, waiting for the player to say whether it did. */
  goodsOffers?: GoodsOffer[];
  /** In a world played the Full way: the spellcasting of everyone in the scene who has any, the player's own character first. */
  casting?: CastingView[];
  /** In a world played the Full way: what a rest could do for each person in the scene, the player's own character first. */
  rest?: RestView[];
  /** The player's own character's level and Experience Points, and what could be added to them now. */
  experience?: ExperienceView;
  /** In a world played the Full way: the class features of those in the scene, with what each has left and what can be used. Left out when nobody has any. */
  /** Whose Heroic Inspiration could throw a die of the last line again. */
  inspire?: InspireView[];
  /** Who could mend a roll of theirs on the last line that failed, and with what: a Bardic Inspiration die, Indomitable (rulebook-mend.ts). */
  mend?: MendOffer[];
  /** The Bardic Inspiration dice held now. */
  bardic?: DieHeld[];
  uses?: UsesView[];
  /** In a fight: the hit that just landed on someone of the player's side, and the Reactions that can answer it before anything else happens. Left out when there is none. */
  answer?: AnswerOffer;
  /**
   * In a world played the Full way: what a spell left on anyone by the minute and still lasts, in a fight or out of
   * one (src/shared/rulebook-lasting.ts). A fight's own lines do not hold what was cast before it began. With it, what
   * acid and rust have had of anybody's armor and weapons (docs/rulebook.md R226).
   */
  lasting?: Given[];
  /** And the Armor Class of everyone in the scene as it stands now, by person id: what an attack against them rolls against. */
  acNow?: Record<number, number>;
  /**
   * In a fight: whose turn it is, when they stand where the Hide action can be taken and are not hidden already
   * (src/shared/rulebook-hide.ts). Left out otherwise.
   */
  hide?: { personId: number; /** It takes only their Bonus Action: a goblin, and a Shadow out of the light. */ quick?: true };
  /**
   * In a fight: whose turn it is, when somebody against them is hidden and they could take the Search action, with whom
   * they could find (src/shared/rulebook-search.ts). Left out otherwise.
   */
  search?: SearchView;
  /** In a fight: what whoever has the turn on the player's side could get ready with the Ready action (src/shared/rulebook-ready.ts). Left out when nothing. */
  ready?: ReadyView;
  /** In a fight: who has something ready now, and what it waits for. Left out when nobody has. */
  readied?: Readied[];
}

/** A world's Rule book page. */
/** What holds somebody to what they chose in one class of theirs. */
export interface ClassHold {
  spells?: SpellHold;
  picks?: PickHold;
  path?: PathHold;
}

export interface RulebookWorldView {
  setting: RulebookSetting;
  sheets: Record<number, Sheet>;
  /** The species this world made for itself, beside the rule book's. */
  species: OwnSpecies[];
  /** The subclasses it has beside the one the rule book prints for each class. */
  subclasses: OwnSubclass[];
  /** The backgrounds it has beside the rule book's (src/shared/rulebook-background.ts). */
  backgrounds: OwnBackground[];
  /** The feats it has beside the rule book's (src/shared/rulebook-own-feat.ts). */
  feats: OwnFeat[];
  /** The spells it has beside the rule book's (src/shared/rulebook-own-spell.ts). */
  spells: readonly OwnSpell[];
  /** The maps of its own it can be fought on. */
  grounds?: OwnGround[];
  /** In a world played the Full way: when each person last finished a Long Rest, by person id. */
  rested?: Record<number, string>;
  /** And what of each person's chosen spells may be taken off now, by person id (src/shared/rulebook-spell-swap.ts). */
  holds?: Record<number, SpellHold>;
  /** The same for the class's other choices (src/shared/rulebook-pick-swap.ts). Full worlds only. */
  picksHeld?: Record<number, PickHold>;
  /** And for a subclass of the world's own and what it had them choose (src/shared/rulebook-path-swap.ts). */
  pathsHeld?: Record<number, PathHold>;
  /** Of everybody with more than one class: the same three for each class of theirs, by its key. */
  classHolds?: Record<number, Record<string, ClassHold>>;
}
