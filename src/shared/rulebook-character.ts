// A sheet started the way the rule book makes a character: from a class, a
// level, a background and a species. Shared by the server and the screen.
// Nothing here touches a world.
//
// Light keeps scores, proficiencies and the always-on features of a check or a saving throw, so that is all that is taken: the
// class's saving throws, the background's skills, the tools either gives, the
// Proficiency Bonus of the level and the book's suggested scores for the
// class. The book leaves a good deal to the player's choice (which skills of
// the class's list, where Expertise goes, how the background raises the
// scores). Those are not guessed at: each is handed back as a sentence that
// says what is still to be chosen, and the boxes of the sheet stay open.
//
// What a class gives is printed in the book as text ("Choose 2: Athletics,
// Insight, or Religion"), and is read from that text here. The few things the
// book says only inside a feature's paragraphs (a Rogue's Expertise, a Monk's
// saving throws at level 14) are written out below, each with the section it
// comes from, and the unit tests hold every one of them against the book.

import type { Ability, ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry } from "./rulebook.ts";
import { BORN_KIN } from "./rulebook-born.ts";
import type { Attack } from "./rulebook-attack.ts";
import { featureOf, featuresFor, type FeatureId } from "./rulebook-features.ts";
import { armorNamed, hindersOf } from "./rulebook-armor.ts";
import { UNARMORED_DEFENSE, armorClassWith, hitDieOf, hitPointsAt, readArmorClass, speedOf } from "./rulebook-full.ts";
import { slotWords, slotsFor, type SheetSpell } from "./rulebook-spells.ts";
import { SUBCLASS_LEVEL, speedBonus, subclassOf } from "./rulebook-classes.ts";
import { alwaysPrepared, classPicks, type AlwaysSpell, type Gifts, type Picks } from "./rulebook-picks.ts";
import {
  ABILITIES,
  ABILITY_NAME,
  SKILLS,
  TOOLS,
  abilityFrom,
  abilityModifier,
  signed,
  skillFrom,
  skillOf,
  toolFrom,
  type Sheet,
  type SkillId,
  type ToolId,
} from "./rulebook-play.ts";

export const LEVEL_MIN = 1;
export const LEVEL_MAX = 20;

/** character-creation/level-advancement, the Character Advancement table: +2 at level 1, one more every four levels. */
export function proficiencyAtLevel(level: number): number {
  return 2 + Math.floor((Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.round(level))) - 1) / 4);
}

/** character-creation/create-your-character/step-3-ability-scores/generate-your-scores: "15, 14, 13, 12, 10, 8". */
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;

/**
 * The Standard Array by Class table of
 * character-creation/create-your-character/step-3-ability-scores/assign-ability-scores:
 * where the book suggests a class puts the six scores. In the order Strength,
 * Dexterity, Constitution, Intelligence, Wisdom, Charisma.
 */
export const STANDARD_ARRAY_BY_CLASS: Record<string, readonly [number, number, number, number, number, number]> = {
  barbarian: [15, 13, 14, 10, 12, 8],
  bard: [8, 14, 12, 13, 10, 15],
  cleric: [14, 8, 13, 10, 15, 12],
  druid: [8, 12, 14, 13, 15, 10],
  fighter: [15, 14, 13, 8, 10, 12],
  monk: [12, 15, 13, 10, 14, 8],
  paladin: [15, 10, 13, 8, 12, 14],
  ranger: [12, 15, 13, 8, 14, 10],
  rogue: [12, 15, 13, 14, 10, 8],
  sorcerer: [10, 13, 14, 8, 12, 15],
  warlock: [8, 14, 13, 12, 10, 15],
  wizard: [8, 12, 13, 15, 14, 10],
};

/** The die of a Monk's Unarmed Strike by level, the Martial Arts column of the Monk Features table. */
export function martialArtsDie(level: number): number {
  return level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6;
}

/** What a class gives a sheet beyond its core traits, as the book says it inside a feature. */
export interface ClassExtras {
  /** Expertise: at this level, in this many more skills. `among` when the book names the skills it may be. */
  expertise: { level: number; count: number; among?: SkillId[]; section: string }[];
  /** Saving throws gained later. */
  saves: { level: number; abilities: Ability[]; section: string }[];
  /** More skills from the class's own list. */
  skills: { level: number; count: number; section: string }[];
  /** The levels of Ability Score Improvement ("You gain this feature again at ... levels"). */
  improvements: number[];
  /** Two scores a class's last feature raises by 4, "to a maximum of 25". Said in a line, like the improvements. */
  raises?: { level: number; name: string; abilities: Ability[]; section: string };
  /** Something a subclass of the book's adds, said as a sentence and left to the player. */
  also: { level: number; text: string; section: string }[];
}

const USUAL_IMPROVEMENTS = [4, 8, 12, 16];
const none = (improvements: number[] = USUAL_IMPROVEMENTS): ClassExtras => ({ expertise: [], saves: [], skills: [], improvements, also: [] });

export const CLASS_EXTRAS: Record<string, ClassExtras> = {
  barbarian: {
    ...none(),
    skills: [{ level: 3, count: 1, section: "classes/barbarian/barbarian-class-features/level-3-primal-knowledge" }],
    raises: { level: 20, name: "Primal Champion", abilities: ["str", "con"], section: "classes/barbarian/barbarian-class-features/level-20-primal-champion" },
  },
  bard: {
    ...none(),
    expertise: [
      { level: 2, count: 2, section: "classes/bard/bard-class-features/level-2-expertise" },
      { level: 9, count: 2, section: "classes/bard/bard-class-features/level-2-expertise" },
    ],
    also: [
      {
        level: 3,
        text: "A Bard of the College of Lore is proficient in three more skills of their choice.",
        section: "classes/bard/bard-subclass-college-of-lore/level-3-bonus-proficiencies",
      },
    ],
  },
  cleric: none(),
  druid: none(),
  fighter: none([4, 6, 8, 12, 14, 16]),
  monk: {
    ...none(),
    saves: [{ level: 14, abilities: [...ABILITIES], section: "classes/monk/monk-class-features/level-14-disciplined-survivor" }],
    raises: { level: 20, name: "Body and Mind", abilities: ["dex", "wis"], section: "classes/monk/monk-class-features/level-20-body-and-mind" },
  },
  paladin: none(),
  ranger: {
    ...none(),
    expertise: [
      { level: 2, count: 1, section: "classes/ranger/ranger-class-features/level-2-deft-explorer" },
      { level: 9, count: 2, section: "classes/ranger/ranger-class-features/level-9-expertise" },
    ],
  },
  rogue: {
    ...none([4, 8, 10, 12, 16]),
    expertise: [
      { level: 1, count: 2, section: "classes/rogue/rogue-class-features/level-1-expertise" },
      { level: 6, count: 2, section: "classes/rogue/rogue-class-features/level-1-expertise" },
    ],
    saves: [{ level: 15, abilities: ["wis", "cha"], section: "classes/rogue/rogue-class-features/level-15-slippery-mind" }],
  },
  sorcerer: none(),
  warlock: none(),
  wizard: {
    ...none(),
    expertise: [
      {
        level: 2,
        count: 1,
        among: ["arcana", "history", "investigation", "medicine", "nature", "religion"],
        section: "classes/wizard/wizard-class-features/level-2-scholar",
      },
    ],
  },
};

/** "class:rogue" gives "rogue". */
export function classKey(cls: Pick<ClassEntry, "id">): string {
  return cls.id.replace(/^class:/, "");
}

/**
 * What the app plays of a species' traits without being told, in a line for
 * whoever fills the sheet (character-origins/character-species/species-descriptions).
 * Only a world played the Full way has Hit Points and Features to play them with.
 */
export const SPECIES_PLAYED: Readonly<Record<string, string>> = {
  dragonborn: "Breath Weapon and their Resistance follow the dragon chosen for them, and from level 5 Draconic Flight is under Features while playing.",
  dwarf: "Stonecunning is under Features while playing, and Dwarven Resilience gives Advantage on a saving throw against the Poisoned condition.",
  elf: "Fey Ancestry gives Advantage on a saving throw against the Charmed condition, magic never puts them to sleep, and the spells of the lineage chosen for them are under Cast.",
  gnome: "the spells of the lineage chosen for them are under Cast, and a Rock Gnome's clockwork is under Features.",
  goliath: "the giant's gift chosen for them is beside an attack or under Features, Powerful Build gives Advantage on a check to end the Grappled condition, and from level 5 Large Form is under Features while playing.",
  human: "Heroic Inspiration comes with each Long Rest, and what the Origin feat chosen for them gives is counted by itself.",
  halfling: "Brave gives Advantage on a saving throw against the Frightened condition.",
  orc: "Adrenaline Rush is under Features while playing. Relentless Endurance happens by itself: once before each Long Rest, a blow that would bring them to 0 Hit Points leaves them at 1.",
  tiefling: "their Resistance and the spells of the legacy chosen for them come by themselves, and the spells are under Cast.",
};

/** What each species that offers a choice lets its people choose, for the line that says it is still open. */
const BORN_WORDS: Readonly<Record<string, string>> = {
  dragonborn: "the kind of dragon they come from",
  elf: "an Elven Lineage",
  gnome: "a Gnomish Lineage",
  goliath: "one gift of the giants",
  human: "their size and one more Origin feat",
  tiefling: "their size and a Fiendish Legacy",
};

/**
 * The species whose traits count, as the tables here name it: "species:elf"
 * gives "elf". A species a world made for itself plays by the traits of one
 * of the book's (src/shared/rulebook-levels.ts), and gives that one's name;
 * one that plays by none gives a name no table knows.
 */
export function speciesKey(species: Pick<SpeciesEntry, "id" | "like">): string {
  return (species.like ?? species.id).replace(/^species:/, "");
}

// ---- reading what the book prints --------------------------------------------------------

const plain = (text: string): string =>
  text
    .replace(/\(see [^)]*\)/gi, " ")
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const countFrom = (word: string): number => NUMBER_WORDS[word.toLowerCase()] ?? Number(word);

/** "Strength and Constitution", "Insight and Religion", "Athletics, Insight, or Religion": the names in a list the book prints. */
function names(text: string): string[] {
  return plain(text)
    .split(/,|\band\b|\bor\b/i)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** A class's saving throws: "Strength and Constitution". */
export function readSaves(text: string): Ability[] {
  const found = names(text).map((n) => abilityFrom(n));
  return ABILITIES.filter((a) => found.includes(a));
}

/** Skills to choose: how many, and from which. */
export interface SkillChoice {
  count: number;
  /** The skills it may be. Every skill when the book says "any". */
  from: SkillId[];
  any: boolean;
}

/** A class's skills: "Choose 2: Athletics, Insight, or Religion", or a Bard's "Choose any 3 skills". Nothing when it cannot be read. */
export function readSkillChoice(text: string): SkillChoice | undefined {
  const t = plain(text);
  const any = /^Choose any (\w+) skills?$/i.exec(t);
  if (any) return { count: countFrom(any[1] ?? ""), from: SKILLS.map((s) => s.id), any: true };
  const some = /^Choose (\w+): (.+)$/i.exec(t);
  if (!some) return undefined;
  const from = names(some[2] ?? "").map((n) => skillFrom(n));
  const count = countFrom(some[1] ?? "");
  // None at once, and some of the list at a later level: a class somebody did not begin with (rulebook-multi.ts).
  if (!Number.isInteger(count) || count < 0 || from.some((id) => id === undefined)) return undefined;
  const ids = from as SkillId[];
  return { count, from: SKILLS.map((s) => s.id).filter((id) => ids.includes(id)), any: false };
}

/** A background's two skills: "Insight and Religion". */
export function readSkills(text: string): SkillId[] {
  const found = names(text).map((n) => skillFrom(n));
  return SKILLS.map((s) => s.id).filter((id) => found.includes(id));
}

type ToolGroup = (typeof TOOLS)[number]["group"];

/** The tools a class or a background gives: those it names, and those it leaves to choose. */
export interface ToolGift {
  given: ToolId[];
  /** How many more to choose, and from which kinds of tool. */
  choose: { count: number; groups: ToolGroup[] } | null;
}

/**
 * A line of tools as the book prints it: "None", "Thieves’ Tools", "Choose 3
 * Musical Instruments", "Choose one type of Artisan’s Tools or Musical
 * Instrument", "Choose one kind of Gaming Set". Nothing when it cannot be read.
 */
export function readToolGift(text: string): ToolGift | undefined {
  const t = plain(text);
  if (t === "" || /^none$/i.test(t)) return { given: [], choose: null };
  const choose = /^Choose (\w+) (?:(?:type|kind)s? of )?(.+)$/i.exec(t);
  if (choose) {
    const count = countFrom(choose[1] ?? "");
    const groups: ToolGroup[] = [];
    for (const part of names(choose[2] ?? "")) {
      if (/^artisan's tools?$/i.test(part)) groups.push("artisan");
      else if (/^musical instruments?$/i.test(part)) groups.push("instrument");
      else if (/^gaming sets?$/i.test(part)) groups.push("game");
      else return undefined;
    }
    if (!Number.isInteger(count) || count < 1 || groups.length === 0) return undefined;
    return { given: [], choose: { count, groups } };
  }
  const given = names(t).map((n) => toolFrom(n));
  if (given.some((id) => id === undefined)) return undefined;
  const ids = given as ToolId[];
  return { given: TOOLS.map((tool) => tool.id).filter((id) => ids.includes(id)), choose: null };
}

// ---- the sheet ---------------------------------------------------------------------------

/** What a species gives a Light sheet. Only two of the book's nine give anything a sheet keeps. */
export const SPECIES_SKILLS: Record<string, { count: number; among?: SkillId[]; section: string }> = {
  // "Keen Senses. You have proficiency in the Insight, Perception, or Survival skill."
  elf: { count: 1, among: ["insight", "perception", "survival"], section: "character-origins/character-species/species-descriptions/elf" },
  // "Skillful. You gain proficiency in one skill of your choice."
  human: { count: 1, section: "character-origins/character-species/species-descriptions/human" },
};

export interface StartedSheet {
  sheet: Sheet;
  /** What the book leaves to choose, each as a sentence. The sheet's boxes stay open for them. */
  left: string[];
}

/**
 * Choices already made, by the step-by-step maker (src/shared/rulebook-maker.ts).
 * Each one given here is put on the sheet, and the sentence that would have
 * left it to the player is not written. One left out is still left to them.
 */
export interface Made {
  /** The six scores as they end up (a class's raise at level 20 included), and a line saying how they were made. */
  scores?: { final: Record<Ability, number>; words: string };
  /** Skills they have from another class of theirs. */
  known?: readonly SkillId[] | undefined;
  /** Skills chosen from the class's list. */
  classSkills?: SkillId[];
  /** The one skill a species gives a choice of. */
  speciesSkill?: SkillId | null;
  /** Where Expertise goes. */
  expertise?: SkillId[];
  /** Tools chosen where the class or the background leaves a choice. */
  tools?: ToolId[];
  /** What they wear and carry. Armor Class is worked out from it (equipment/armor). */
  worn?: { armor: (Pick<ArmorEntry, "name" | "armorClass"> & { category?: string }) | null; shield: Pick<ArmorEntry, "name" | "armorClass"> | null };
  /** What they attack with, worked out from their weapons. */
  attacks?: Attack[];
  /** The spells they have. */
  spells?: SheetSpell[];
  /** A Wizard's spellbook: the level 1+ spells in it. */
  spellbook?: string[];
  /** Their subclass is the one the rule book prints for the class. Left out: not said, and the sheet says where it is chosen. */
  subclass?: boolean;
  /** The class's own choices as answered in the steps, and what they give. Left out: not asked, and the sheet says what the steps ask. */
  picks?: Picks;
  gifts?: Gifts;
  /** The spells they always have prepared, as the steps worked them out with the rule book at hand. Left out: worked out here, without the ones a choice names. */
  always?: AlwaysSpell[];
}

/** The feet a class adds to their Speed in what they wear. */
export function fasterBy(key: string, level: number, worn: Made["worn"]): number {
  const free = key === "monk" ? !worn?.armor && !worn?.shield : !/^Heavy/i.test(worn?.armor?.category ?? "");
  return free ? speedBonus(key, level) : 0;
}

/** The name the maker gives a Monk's own Unarmed Strike among the attacks. */
export const UNARMED_STRIKE = "Unarmed Strike";

const GROUP_WORDS: Record<ToolGroup, string> = { artisan: "artisan's tools", instrument: "musical instruments", game: "gaming sets", other: "kits and tools" };

const listed = (items: string[], last: "or" | "and"): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`);
const skillNames = (ids: readonly SkillId[]): string[] => ids.map((id) => skillOf(id)?.name ?? id);
/** "A Rogue", "An Elf". */
const a = (word: string): string => (/^[aeiou]/i.test(word) ? `An ${word}` : `A ${word}`);
/** "a Rogue", "an Elf". */
const an = (word: string): string => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`);
const times = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * The sheet a class, a level, a background and a species start someone with,
 * and what is still theirs to choose. The steps are those of
 * character-creation/create-your-character.
 */
export function sheetFromClass(
  cls: ClassEntry,
  level: number,
  background?: BackgroundEntry | null,
  species?: SpeciesEntry | null,
  opts: { full?: boolean; made?: Made; /** Their level as a character, where it is one class of several. */ total?: number } = {},
): StartedSheet {
  const key = classKey(cls);
  const lvl = Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.round(level)));
  const extras = CLASS_EXTRAS[key] ?? none();
  const left: string[] = [];
  const who = `${a(cls.name)} of level ${lvl}`;
  const made = opts.made ?? {};

  // Step 3: the scores. The book's suggestion for the class, before the background raises any.
  const array = STANDARD_ARRAY_BY_CLASS[key];
  const scores = made.scores
    ? { ...made.scores.final }
    : (Object.fromEntries(ABILITIES.map((ability, i) => [ability, array?.[i] ?? 10])) as Record<Ability, number>);

  // Step 1: what the class gives.
  const saves = new Set<Ability>(readSaves(cls.coreTraits["Saving Throw Proficiencies"] ?? ""));
  for (const more of extras.saves) if (lvl >= more.level) for (const ability of more.abilities) saves.add(ability);

  const tools = new Set<ToolId>();
  const classTools = readToolGift(cls.coreTraits["Tool Proficiencies"] ?? "");
  for (const id of classTools?.given ?? []) tools.add(id);

  // Step 2: what the background gives.
  const skills = new Set<SkillId>(background ? readSkills(background.skillProficiencies) : []);
  const backgroundTools = background ? readToolGift(background.toolProficiency) : undefined;
  for (const id of backgroundTools?.given ?? []) tools.add(id);
  for (const id of [...(made.classSkills ?? []), ...(made.known ?? [])]) skills.add(id);
  if (made.speciesSkill) skills.add(made.speciesSkill);
  for (const id of made.tools ?? []) tools.add(id);
  // classes/bard/bard-subclass-college-of-lore/level-3-bonus-proficiencies: three more skills, chosen in the steps.
  for (const id of made.gifts?.skills ?? []) if (SKILLS.some((s) => s.id === id)) skills.add(id as SkillId);

  // What is left to choose, in the order the sheet's boxes come.
  if (made.scores) {
    left.push(made.scores.words);
  } else if (array) {
    left.push(
      background
        ? `The scores are the book's suggested Standard Array for ${an(cls.name)}. ${a(background.name)} then raises ${listed(background.abilityScores, "and")}: one of them by 2 and another by 1, or all three by 1, none above 20.`
        : `The scores are the book's suggested Standard Array for ${an(cls.name)}. A background then raises three of them: one by 2 and another by 1, or all three by 1.`,
    );
  }
  const improved = extras.improvements.filter((l) => l <= lvl).length;
  if (improved > 0 && !made.scores) {
    left.push(`By level ${lvl} ${an(cls.name)} has had ${times(improved, "Ability Score Improvement", "Ability Score Improvements")}. Each raises one score by 2 or two scores by 1, or is traded for another feat. The steps that make a character ask for each.`);
  }

  const raises = extras.raises;
  if (raises && lvl >= raises.level && !made.scores) {
    left.push(`At level ${raises.level} ${raises.name} raises ${listed(raises.abilities.map((x) => ABILITY_NAME[x]), "and")} by 4 each, to 25 at most. That is not added here.`);
  }

  const choice = readSkillChoice(cls.coreTraits["Skill Proficiencies"] ?? "");
  if (choice && choice.count > 0 && made.classSkills === undefined) {
    const more = extras.skills.filter((s) => lvl >= s.level).reduce((n, s) => n + s.count, 0);
    const count = choice.count + (choice.any ? 0 : more);
    left.push(choice.any ? `${who} chooses any ${times(choice.count, "skill", "skills")}.` : `${who} chooses ${times(count, "skill", "skills")} from ${listed(skillNames(choice.from), "and")}.`);
  }
  const fromSpecies = species ? SPECIES_SKILLS[speciesKey(species)] : undefined;
  if (species && fromSpecies && made.speciesSkill === undefined) {
    left.push(
      fromSpecies.among
        ? `${a(species.name)} is also proficient in one of ${listed(skillNames(fromSpecies.among), "or")}.`
        : `${a(species.name)} is also proficient in one more skill of their choice.`,
    );
  }
  // What the app plays of a species by itself, so that nobody looks for a box to tick.
  const plays = species && opts.full ? SPECIES_PLAYED[speciesKey(species)] : undefined;
  if (species && plays) left.push(`${a(species.name)}: ${plays}`);
  if (species && BORN_KIN.includes(speciesKey(species)) && made.picks === undefined) left.push(`${a(species.name)} also chooses ${BORN_WORDS[speciesKey(species)]}. It is asked on this sheet, under "Class and level".`);
  // A species the world made for itself: which of the book's it plays as, and its traits in the world's own words.
  if (species?.like && species.likeName) {
    left.push(`${a(species.name)} plays by the rule book's traits of ${an(species.likeName)}${species.traits.length > 0 ? `: ${listed(species.traits, "and")}` : ""}.`);
  }
  if (species?.ownTraits && species.ownTraits.length > 0) {
    left.push(`${a(species.name)} of this world also has: ${species.ownTraits.join("; ")}. What these do is not on the sheet.`);
  }
  for (const more of extras.also) if (lvl >= more.level && made.picks === undefined) left.push(more.text);

  const expertise = extras.expertise.filter((e) => lvl >= e.level);
  const expert = expertise.reduce((n, e) => n + e.count, 0);
  if (expert > 0 && made.expertise === undefined) {
    const among = expertise.find((e) => e.among)?.among;
    left.push(
      among
        ? `${who} has Expertise in one of ${listed(skillNames(among), "or")}, if they are proficient in it.`
        : `${who} has Expertise in ${expert} of their skills.`,
    );
  }

  for (const [gift, giver] of [
    [classTools, a(cls.name)],
    [backgroundTools, background ? a(background.name) : ""],
  ] as const) {
    if (!gift?.choose || made.tools !== undefined) continue;
    left.push(`${giver} chooses ${gift.choose.count} of the ${listed(gift.choose.groups.map((g) => GROUP_WORDS[g]), "or")}, under Tools.`);
  }
  const sheet: Sheet = {
    scores,
    proficiency: proficiencyAtLevel(opts.total ?? lvl),
    skills: SKILLS.map((s) => s.id).filter((id) => skills.has(id)),
    expertise: SKILLS.map((s) => s.id).filter((id) => skills.has(id) && (made.expertise ?? []).includes(id)),
    saves: ABILITIES.filter((ability) => saves.has(ability)),
    tools: TOOLS.map((tool) => tool.id).filter((id) => tools.has(id)),
  };
  // The always-on features that change a roll, which this class at this level and this species give for certain.
  // Light plays checks and saving throws only, so a feature of a fight is left for a world played the Full way.
  const speciesId = species ? speciesKey(species) : null;
  // A subclass is the player's choice. The Champion is the one the rule book prints for a Fighter.
  const sub = lvl >= SUBCLASS_LEVEL && made.subclass === true;
  const champion: FeatureId[] = key === "fighter" && sub ? ["remarkable-athlete", "improved-critical", ...(lvl >= 15 ? (["superior-critical"] as const) : []), ...(lvl >= 18 ? (["defy-death"] as const) : [])] : [];
  // What a choice of the steps switches on: a Thaumaturge's or a Magician's bonus to a check.
  const chosen = (made.gifts?.features ?? []).filter((id): id is FeatureId => featureOf(id) !== undefined);
  const features = [...featuresFor(key, lvl, speciesId), ...champion, ...chosen].filter((id) => opts.full || !featureOf(id)?.full);
  if (features.length > 0) {
    sheet.features = features;
    left.push(`Ticked under Features, because they are always on and change a roll: ${listed(features.map((id) => featureOf(id)?.name ?? id), "and")}.`);
  }
  const printed = subclassOf(key);
  if (lvl >= SUBCLASS_LEVEL && printed && made.subclass === undefined) {
    left.push(`${a(cls.name)} chooses a subclass at level 3. The rule book prints one, the ${printed.name}: "Make the choices step by step" takes it, and its features come with each level.`);
  }
  // The class's own choices: said as they were answered, or named for the steps to ask.
  if (made.gifts) left.push(...made.gifts.lines);
  else {
    // A world played Light keeps no attacks and no spells: only a choice that touches a check is named there.
    const asks = [
      ...new Set(
        classPicks({ cls: key, level: lvl, sub: false, picks: {}, proficient: () => true, skills: [] }, { weapons: [], spells: [] })
          .filter((p) => opts.full || p.id === "order" || p.id === "lore-skills")
          .map((p) => p.feature),
      ),
    ];
    if (asks.length > 0) left.push(`${who} also chooses: ${listed(asks, "and")}. "Make the choices step by step" asks ${asks.length === 1 ? "it" : "them"}.`);
  }
  if (!opts.full) {
    left.push("Light keeps scores, proficiencies and the features that change a check or a saving throw. Whatever else a class gives, such as Hit Points and spells, is not here.");
    return { sheet, left };
  }

  // What a fight needs, for a world played the Full way.
  const die = hitDieOf(cls);
  const dex = abilityModifier(scores.dex);
  // classes/sorcerer/sorcerer-subclass-draconic-sorcery/level-3-draconic-resilience: "Your Hit Point maximum increases
  // by 3, and it increases by 1 whenever you gain another Sorcerer level", and "While you aren't wearing armor, your base
  // Armor Class equals 10 plus your Dexterity and Charisma modifiers".
  const draconic = key === "sorcerer" && sub;
  const bare: { with: "con" | "wis" | "cha"; shield: boolean } | undefined = draconic ? { with: "cha", shield: true } : UNARMORED_DEFENSE[key];
  const bareName = draconic ? "a Draconic Sorcerer's Draconic Resilience" : `${an(cls.name)}'s Unarmored Defense`;
  // With armour on, the armour's own line. With none, 10 and Dexterity, or a class's Unarmored Defense, which a
  // Monk's Shield takes away and a Barbarian's Shield adds to.
  const worn = made.worn;
  const shieldPlus = worn?.shield ? (readArmorClass(worn.shield.armorClass)?.base ?? 0) : 0;
  const unarmored = bare && !(worn?.shield && !bare.shield);
  // feats/feat-descriptions/fighting-style-feats/defense: "While you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class."
  const defense = worn?.armor ? (made.gifts?.acInArmor ?? 0) : 0;
  const ac = worn?.armor
    ? armorClassWith(worn.armor, worn.shield, scores.dex) + defense
    : 10 + dex + (unarmored ? abilityModifier(scores[bare.with]) : 0) + shieldPlus;
  // A Barbarian's Fast Movement ("while you aren't wearing Heavy armor") and a Monk's Unarmored Movement ("while you
  // aren't wearing armor or wielding a Shield").
  // A Ranger's Roving, from level 6: "Your Speed increases by 10 feet while you aren't wearing Heavy armor."
  const fast = fasterBy(key, lvl, worn);
  // Resistance a choice of the steps gives: a Land Druid's Nature's Ward, a Draconic Sorcerer's Elemental Affinity.
  const resist = [...new Set([...(speciesId === "dwarf" ? (["Poison"] as const) : []), ...(made.gifts?.resist ?? [])])];
  // character-origins/character-species/species-descriptions/dwarf: "Your Hit Point maximum increases by 1, and it
  // increases by 1 again whenever you gain a level", and "You have Resistance to Poison damage".
  const dwarf = speciesId === "dwarf";
  // feats/feat-descriptions/origin-feats/alert, "Initiative Proficiency": "When you roll Initiative, you can add your Proficiency Bonus to the roll."
  const feat = background ? plain(background.feat) : "";
  const alert = feat === "Alert" ? sheet.proficiency : 0;
  sheet.vitals = {
    hpMax: hitPointsAt(die, lvl, scores.con) + (dwarf ? lvl : 0) + (draconic ? lvl : 0),
    ac,
    speed: speedOf(species) + fast,
    initiative: dex + alert,
    resist,
    immune: [],
    vulnerable: [],
    deathSaves: true,
    // rules-glossary/rules-definitions/hit-point-dice: one Hit Point Die for each level.
    hitDice: { count: lvl, die },
  };
  left.push(
    `Hit Points are ${sheet.vitals.hpMax}: a d${die} Hit Point Die at each level, counted the fixed way, with Constitution ${scores.con}${dwarf ? `, and ${lvl} more for a Dwarf's Dwarven Toughness` : ""}${draconic ? `, and ${lvl} more for Draconic Resilience` : ""}. If Constitution is raised, they rise by ${lvl} for each step its modifier gains.`,
  );
  // What they wear is kept on the sheet, for the rolls it changes and the Speed it costs (src/shared/rulebook-armor.ts).
  if (worn) {
    sheet.worn = { armor: armorNamed(worn.armor?.name ?? "")?.name ?? "", shield: !!worn.shield };
    // The form names the class on the sheet only after this, so it is named here.
    const costs = hindersOf({ ...sheet, character: { cls: cls.id, choices: { picks: made.picks ?? {} } } });
    if (costs.slowerWhy) left.push(costs.slowerWhy);
    if (costs.untrained) left.push(`They wear ${costs.untrained}: Disadvantage on every roll made with Strength or Dexterity, and no spells, until they take it off.`);
  }
  if (worn?.armor || worn?.shield) {
    const on = [worn.armor?.name, worn.shield ? "a Shield" : ""].filter(Boolean) as string[];
    left.push(
      `Armor Class is ${ac} in ${listed(on, "and")}${!worn.armor && unarmored ? `, with ${bareName} under it` : ""}${defense > 0 ? `, with ${defense} more for the Defense style` : ""}. If their Dexterity changes, work it out again beside the Armor Class box.`,
    );
  } else {
    left.push(
      bare
        ? `Armor Class is ${ac} with no armour on: 10 plus the Dexterity and ${ABILITY_NAME[bare.with]} modifiers, which is ${bareName}${bare.shield ? ", and a Shield still adds to it" : ", and it does not count while a Shield is carried"}.`
        : `Armor Class is ${ac} with no armour on: 10 plus the Dexterity modifier. Choose what they wear beside the Armor Class box.`,
    );
  }
  if (fast > 0) {
    left.push(
      `Speed is ${sheet.vitals.speed} feet: ${fast} more for ${key === "monk" ? "a Monk's Unarmored Movement, with no armour and no Shield" : key === "ranger" ? "a Ranger's Roving, with no Heavy armor" : "a Barbarian's Fast Movement, with no Heavy armor"}.`,
    );
  }
  for (const line of made.gifts?.resistWhy ?? []) left.push(line);
  if (alert > 0 && background) {
    left.push(`Initiative is ${signed(dex + alert)}: the Dexterity modifier, and the Proficiency Bonus from ${an(background.name)}'s feat, Alert.`);
  } else if (feat && background) {
    left.push(
      feat === "Savage Attacker"
        ? `${a(background.name)} also has the feat Savage Attacker: once a turn, when they hit with a weapon, the app rolls the weapon's dice twice and the better roll stands.`
        : `${a(background.name)} also has the feat ${feat}.${/^Magic Initiate/.test(feat) ? " Its two cantrips and its level 1 spell are chosen in the steps, or on the sheet under Class and level." : feat === "Skilled" ? " Its three skills or tools are chosen in the steps, or on the sheet under Class and level." : " What it gives is under Class and level on the sheet."}`,
    );
  }
  // The maker adds a Monk's Unarmed Strike among the attacks itself, and then there is nothing to add by hand.
  if (key === "monk" && !(made.attacks ?? []).some((x) => x.name === UNARMED_STRIKE)) {
    const best = Math.max(0, dex, abilityModifier(scores.str));
    left.push(
      `A Monk's Unarmed Strike may use Dexterity and rolls a d${martialArtsDie(lvl)} (Martial Arts), which the Unarmed Strike everyone has does not know. Add it by hand under Attacks: ${signed(best + sheet.proficiency)} to hit, 1d${martialArtsDie(lvl)} + ${best} Bludgeoning.`,
    );
  }
  if (made.attacks && made.attacks.length > 0) {
    sheet.attacks = made.attacks;
    left.push(`Their attacks are worked out from the book's weapon table and their scores: ${listed(made.attacks.map((x) => x.name), "and")}.`);
  }
  // A class that casts spells: its spellcasting ability and its spell slots at this level. Which spells is the player's choice.
  const spellcasting = slotsFor(key, lvl);
  if (spellcasting) {
    // "You always have the ... spell prepared": theirs whatever they choose, and counted against nothing.
    // The steps hand the list over with the spells chosen for a feature named in it (a Warlock's Mystic Arcanum).
    const always = made.always ?? alwaysPrepared({ cls: key, level: lvl, sub, picks: made.picks ?? {} });
    const spells: SheetSpell[] = [
      // One that is theirs on themselves alone can be chosen as well, and is cast on anybody then (docs/rulebook.md R255).
      ...(made.spells ?? []).filter((x) => !always.some((y) => !y.self && y.name.toLowerCase() === x.name.toLowerCase())),
      ...always.filter((x) => !x.self || !(made.spells ?? []).some((y) => y.name.toLowerCase() === x.name.toLowerCase())).map((x): SheetSpell => ({ name: x.name, per: x.per, asLevel: 0, ...(x.free > 0 ? { free: x.free } : {}) })),
    ];
    sheet.casting = { ...spellcasting, dc: null, attack: null, spells, ...(made.spellbook ? { spellbook: [...made.spellbook] } : {}) };
    left.push(
      made.spells
        ? `They cast spells with ${ABILITY_NAME[spellcasting.ability]}. ${slotWords(spellcasting)} The spells chosen are under Spellcasting.`
        : `They cast spells with ${ABILITY_NAME[spellcasting.ability]}. ${slotWords(spellcasting)} Which spells they have is theirs to choose: add them under Spellcasting.`,
    );
    if (always.length > 0) {
      const free = always.filter((x) => x.free > 0);
      left.push(
        `Always prepared, beyond the ones they choose: ${listed(always.map((x) => `${x.name} (${x.from})`), "and")}.${
          free.length > 0 ? ` Without a spell slot before a Long Rest: ${listed(free.map((x) => `${x.name} ${x.free === 1 ? "once" : `${x.free} times`}`), "and")}.` : ""
        }`,
      );
    }
  }
  left.push("What their class lets them use while playing, such as the features that are spent or switched on, is under Features on the play screen, and the app counts it.");
  return { sheet, left };
}

/** "a level 5 Rogue, Criminal, Human": what a started sheet was started from, for the screen. */
export function startedFrom(cls: ClassEntry, level: number, background?: BackgroundEntry | null, species?: SpeciesEntry | null): string {
  return [`a level ${Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.round(level)))} ${cls.name}`, background?.name, species?.name].filter(Boolean).join(", ");
}
