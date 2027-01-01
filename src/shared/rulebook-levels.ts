// Going up a level, and the species a world makes for itself. Shared by the
// server and the screen. Nothing here touches a world.
//
// A sheet made by the rule book's steps remembers what it was made from: the
// class, the level, the background, the species and each choice. Experience
// is a number on the sheet. With enough of it the same steps are asked again
// one level higher, and what the higher level gives is laid over the sheet as
// it stands now, so that whatever was changed by hand since stays changed.
//
// The numbers are the book's own: the Character Advancement table for what a
// level costs, and the XP Budget per Character table for what a job is worth
// when no fight says so.

import type { Ability, BackgroundEntry, ClassEntry, SpeciesEntry } from "./rulebook.ts";
import { LEVEL_MAX, LEVEL_MIN, sheetFromClass } from "./rulebook-character.ts";
import { readBorn, type Born } from "./rulebook-born.ts";
import { OWN_GROUND, type OwnBackground } from "./rulebook-background.ts";
import type { OwnFeat } from "./rulebook-own-feat.ts";
import { BOON_LEVEL, readTaken } from "./rulebook-featlist.ts";
import { featsBeside, readFeats, type Feats } from "./rulebook-feats.ts";
import { readPath, type OwnSubclass, type Path } from "./rulebook-subclass.ts";
import { XP_BUDGET, type Budget } from "./rulebook-encounter.ts";
import { AC_HIGH, AC_LOW, HIT_DICE_MOST, HP_HIGH, HP_LOW, INITIATIVE_HIGH, INITIATIVE_LOW, SPEED_HIGH, diceKinds, hitDieOf, pooledDice, type Vitals } from "./rulebook-full.ts";
import { makeCharacter, makerPlan, type MadeCharacter, type MakerBook, type MakerChoices, type MakerPlan, type Raise, type ScoreMethod } from "./rulebook-maker.ts";
import { ABILITIES, ABILITY_NAME, PROFICIENCY_MAX, PROFICIENCY_MIN, SCORE_MAX, SCORE_MIN, SKILLS, TOOLS, abilityModifier, signed, skillOf, toolOf, type Sheet, type SkillId, type ToolId } from "./rulebook-play.ts";
import { featureOf } from "./rulebook-features.ts";
import { SPELLBOOK_MOST, slotWords } from "./rulebook-spells.ts";
import { masteryCount } from "./rulebook-classes.ts";
import { readPicks, type Picks } from "./rulebook-picks.ts";
import { PICK_GROUPS } from "./rulebook-pick-swap.ts";
import { asOther, isMulti, keyOfClass, multiWhy, orderOf, partOf, partsOf, totalLevel, withPart } from "./rulebook-multi.ts";
import { makeWhole, type MadeWhole } from "./rulebook-whole.ts";

// ---- experience ----------------------------------------------------------------------------

/**
 * character-creation/level-advancement, the Character Advancement table: the
 * Experience Points a character needs to reach each level from 1 to 20.
 */
export const XP_FOR_LEVEL: readonly number[] = [
  0, 300, 900, 2_700, 6_500, 14_000, 23_000, 34_000, 48_000, 64_000, 85_000, 100_000, 120_000, 140_000, 165_000, 195_000, 225_000, 265_000, 305_000, 355_000,
];

/** The page of the rule book that says how a level is gained (character-creation/level-advancement). */
export const ADVANCEMENT_PAGE = 23;

/** "class:fighter" as a word for a list, when the book is not open: "Fighter". */
export function classWord(id: string): string {
  return id
    .replace(/^class:/, "")
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** The most a sheet keeps. Past level 20 the book has no further level to reach. */
export const EXPERIENCE_MOST = 9_999_999;
/** The most one award adds or takes off. */
export const AWARD_MOST = 1_000_000;

const levelIn = (level: number): number => Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.round(level)));

/** What a level costs: "When your XP total equals or exceeds a number in the Experience Points column, you reach the corresponding level." */
export function experienceFor(level: number): number {
  return XP_FOR_LEVEL[levelIn(level) - 1] ?? 0;
}

/** The level an Experience Point total reaches by the table. */
export function levelReached(experience: number): number {
  let level = LEVEL_MIN;
  for (let l = LEVEL_MIN; l <= LEVEL_MAX; l += 1) if (experience >= experienceFor(l)) level = l;
  return level;
}

/** Where a character stands on the way to their next level. */
export interface Progress {
  level: number;
  experience: number;
  /** What the next level costs. Null at level 20. */
  next: number | null;
  /** How much is still missing. 0 when there is enough, and at level 20. */
  missing: number;
  /** There is a next level and enough experience for it. */
  ready: boolean;
}

export function progressOf(level: number, experience: number): Progress {
  const at = levelIn(level);
  const next = at >= LEVEL_MAX ? null : experienceFor(at + 1);
  const missing = next === null ? 0 : Math.max(0, next - experience);
  return { level: at, experience, next, missing, ready: next !== null && missing === 0 };
}

/** "120 of the 300 Experience Points level 2 takes." */
export function progressWords(p: Progress): string {
  if (p.next === null) return `${p.experience.toLocaleString("en-US")} Experience Points. Level ${LEVEL_MAX} is the highest the rule book goes.`;
  const next = p.next.toLocaleString("en-US");
  const has = p.experience.toLocaleString("en-US");
  return p.ready
    ? `${has} Experience Points, and level ${p.level + 1} takes ${next}: enough to go up a level.`
    : `${has} of the ${next} Experience Points level ${p.level + 1} takes. ${p.missing.toLocaleString("en-US")} to go.`;
}

/**
 * What a job is worth when no fight says so. The book counts experience by
 * what was overcome, and gives each character a budget for a fight of low,
 * moderate or high difficulty at their level
 * (gameplay-toolbox/combat-encounters/combat-encounter-difficulty/step-2-determine-your-xp-budget).
 * A job done is counted here as one such fight: an easy errand low, an
 * ordinary job moderate, one that nearly went wrong high.
 */
export function jobExperience(level: number): Budget {
  const [low, moderate, high] = XP_BUDGET[levelIn(level) - 1]!;
  return { low, moderate, high };
}

/** An opponent who is down, and what the rule book says they are worth. */
export interface FoeDown {
  personId: number;
  name: string;
  /** The XP of their Challenge Rating. Null: their sheet gives none, and what they are worth is the player's to say. */
  xp: number | null;
}

/** What the play screen is told about the player's own character's level and experience. */
export interface ExperienceView {
  personId: number;
  name: string;
  /** "Fighter", when the sheet says what it was made from. */
  className: string | null;
  /** Their level: from what the sheet was made from, or else as far as the sheet tells it (its Hit Point Dice). Null: it tells nothing. */
  level: number | null;
  /** The sheet says what it was made from, so they can go up a level by the rule book. */
  made: boolean;
  /** They have a sheet at all. Without one there is nothing to keep experience on. */
  hasSheet: boolean;
  experience: number;
  progress: Progress | null;
  /** What a job done is worth at their level. Null with no level. */
  jobs: Budget | null;
  /** Opponents who are down in this story and whose experience was not taken yet. Only in a world played the Full way. */
  foes: FoeDown[];
  /** How many share that experience: everyone on the player's side of the latest fight, their own character included. */
  sharers: number;
  /** What was last added in this story, oldest first. */
  recent: { amount: number; why: string }[];
}

/** Adding to someone's Experience Points from the play screen: a number, or what the opponents who are down are worth. */
export type ExperienceRequest = { amount: number; why?: string } | { fight: true; shared?: number };

/** What the opponents who are down come to for each of those who share it. The book divides it evenly; what is left over is dropped. */
export function fightShare(foes: readonly FoeDown[], sharers: number): number {
  const total = foes.reduce((n, f) => n + (f.xp ?? 0), 0);
  return Math.floor(total / Math.max(1, Math.round(sharers)));
}

/** Checks the experience on a sheet that came from outside. */
export function readExperience(raw: unknown): { experience: number | null; error?: string } {
  if (raw === undefined || raw === null) return { experience: null };
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > EXPERIENCE_MOST) {
    return { experience: null, error: `Experience Points should be a whole number from 0 to ${EXPERIENCE_MOST.toLocaleString("en-US")}.` };
  }
  return { experience: raw };
}

// ---- what a sheet was made from --------------------------------------------------------------

/**
 * What a character's sheet was made from, kept so that they can go up a level
 * by the rule book. A sheet taken from a stat block, or filled in by hand
 * alone, has none.
 */
export interface Character {
  /** The class, by its id in the rule book: "class:fighter". Of somebody with levels in more than one, the class they began with. */
  cls: string;
  /** Their level in that class. The level of the whole character is `totalLevel` (rulebook-multi.ts). */
  level: number;
  /** The further classes they have levels in, in the order they took them up. Left out for somebody of one class. */
  also?: OtherClass[];
  /** Which class each of their levels was taken in, lowest first, by the class's key. Only with more than one class. */
  order?: string[];
  /** "background:soldier", one of the world's own ("own-background:lamplighter"), or null for none. */
  background: string | null;
  /** One of the book's species ("species:elf"), one the world made for itself ("own:mossling"), or null for none. */
  species: string | null;
  /** One of several classes seen by itself (`partsOf` in rulebook-multi.ts): the level of the whole character. Never saved. */
  total?: number;
  /** Each choice made in the steps. Null when the sheet was filled from the four boxes and the choices left to do by hand. */
  choices: MakerChoices | null;
  /** The weapons whose mastery they use, by id, on a sheet that keeps no choices of the steps. With those kept, they are among them. */
  masteries?: string[];
  /** When those weapons were last settled. The server writes it, and only a Long Rest after it lets them be changed. */
  drilled?: string;
  /**
   * When the spells they prepared, and when their cantrips, were last settled (src/shared/rulebook-spell-swap.ts). The
   * server writes both, and a class that changes them after a Long Rest needs one that ended later.
   */
  spellsAt?: string;
  cantripsAt?: string;
  /** When a High Elf's Wizard cantrip was last settled (src/shared/rulebook-born-swap.ts). The server writes it. */
  bornAt?: string;
  /**
   * When each of the class's choices that goes by a rest last changed, by group (src/shared/rulebook-pick-swap.ts):
   * the forms of Wild Shape, a land, Hunter's Prey. The server writes it.
   */
  pickedAt?: Record<string, string>;
  /**
   * The species of the rule book whose traits count for them, as its tables
   * name it: "elf". For one of the book's species that is the species itself;
   * a species a world made for itself plays as one of the book's, or as none.
   * The server works it out each time it reads a sheet, so what is kept here
   * is never trusted. Left out when none counts.
   */
  kin?: string;
  /**
   * What they chose of what their species offers: a giant's gift, a dragon, a
   * lineage, an Origin feat (src/shared/rulebook-born.ts). Asked on the sheet
   * of a character made at any time, and left out while nothing is chosen.
   */
  born?: Born;
  /** What they chose of the Origin feats their background and a Warlock's invocation give (src/shared/rulebook-feats.ts). */
  feats?: Feats;
  /** The subclass of the world's own they took, in place of the book's. */
  path?: Path;
  /** That subclass, as the world has it. The server puts it here each time it reads a sheet, and what is sent back is never kept. */
  own?: OwnSubclass;
  /** The background of the world's own they have, as the world has it. The server puts it here at each reading too, and what is sent back is never kept. */
  ground?: OwnBackground;
  /** The feats of the world's own that this sheet names, as the world has them. The server puts them here at each reading too, and what is sent back is never kept. */
  ownFeats?: readonly OwnFeat[];
}

/** A class somebody has levels in beside the one they began with, with everything that was chosen for it. Of its choices only those of the class count: the scores, the background's and the species' stand with the first. */
export type OtherClass = Pick<Character, "cls" | "level" | "choices" | "masteries" | "drilled" | "spellsAt" | "cantripsAt" | "pickedAt" | "feats" | "path" | "own">;

/** The time of a choice of a subclass of the world's own (PATH_TIME in rulebook-path-swap.ts). */
const OWN_TIME = /^own-[a-z0-9-]{1,40}$/;
const WHEN = /^\d{4}-\d\d-\d\dT[\d:.]{8,12}Z$/;
/** The times a sheet keeps for its class choices: only for a group there is, and only a time. */
const pickedOf = (raw: unknown): { pickedAt?: Record<string, string> } => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const kept = Object.entries(raw as Record<string, unknown>).filter((e): e is [string, string] => (PICK_GROUPS.includes(e[0]) || OWN_TIME.test(e[0])) && typeof e[1] === "string" && WHEN.test(e[1]));
  return kept.length > 0 ? { pickedAt: Object.fromEntries(kept) } : {};
};
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const idOf = (raw: unknown, prefixes: readonly string[]): string | null => {
  if (typeof raw !== "string") return null;
  const at = raw.indexOf(":");
  if (at < 1) return null;
  return prefixes.includes(raw.slice(0, at)) && ID.test(raw.slice(at + 1)) ? raw : null;
};
const abilityOf = (raw: unknown): Ability | null => ABILITIES.find((a) => a === raw) ?? null;
const skillIds: readonly string[] = SKILLS.map((s) => s.id);
const toolIds: readonly string[] = TOOLS.map((t) => t.id);
const METHODS: readonly ScoreMethod[] = ["array", "points", "own"];
const listOf = (raw: unknown, most: number): unknown[] => (Array.isArray(raw) ? raw.slice(0, most) : []);
const namesOf = (raw: unknown, most: number): string[] => [
  ...new Set(
    listOf(raw, most)
      .filter((x): x is string => typeof x === "string")
      .map((x) => x.trim().slice(0, 80))
      .filter(Boolean),
  ),
];

/** Puts the choices of the steps in shape. Anything it does not know is dropped: whether a choice follows the book is the maker's to say. */
export function readChoices(raw: unknown): MakerChoices | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const rawScores = (r.scores && typeof r.scores === "object" ? r.scores : {}) as Record<string, unknown>;
  const scores = {} as Record<Ability, number>;
  for (const a of ABILITIES) {
    const v = rawScores[a];
    if (typeof v !== "number" || !Number.isInteger(v) || v < SCORE_MIN || v > SCORE_MAX) return null;
    scores[a] = v;
  }
  const rawRaise = (r.raise && typeof r.raise === "object" ? r.raise : null) as Record<string, unknown> | null;
  const raise: Raise | null = rawRaise ? { pattern: rawRaise.pattern === "1-1-1" ? "1-1-1" : "2-1", two: abilityOf(rawRaise.two), one: abilityOf(rawRaise.one) } : null;
  const feats = readTaken(r.feats);
  return {
    method: METHODS.find((m) => m === r.method) ?? "own",
    scores,
    raise,
    improvements: listOf(r.improvements, 10).map((pair) => {
      const p = listOf(pair, 2);
      return [abilityOf(p[0]), abilityOf(p[1])];
    }),
    ...(feats ? { feats } : {}),
    classSkills: namesOf(r.classSkills, 18).filter((id): id is SkillId => skillIds.includes(id)),
    speciesSkill: typeof r.speciesSkill === "string" && skillIds.includes(r.speciesSkill) ? (r.speciesSkill as SkillId) : null,
    expertise: namesOf(r.expertise, 18).filter((id): id is SkillId => skillIds.includes(id)),
    tools: listOf(r.tools, 4).map((list) => namesOf(list, 12).filter((id): id is ToolId => toolIds.includes(id))),
    equipment: listOf(r.equipment, 4).map((key) => (typeof key === "string" && /^[A-Z]$/.test(key) ? key : null)),
    cantrips: namesOf(r.cantrips, 40),
    spells: namesOf(r.spells, 80),
    ...(Array.isArray(r.spellbook) ? { spellbook: namesOf(r.spellbook, SPELLBOOK_MOST) } : {}),
    // A sheet saved before every class had its subclass kept it as a Fighter's "champion".
    subclass: r.subclass === true || r.champion === true,
    picks: readPicks(r.picks),
  };
}

/** What is kept of one class, for the one they began with and every other alike. */
function classIn(r: Record<string, unknown>): { part: OtherClass; feats: Feats | undefined } | { error: string } {
  const cls = idOf(r.cls, ["class"]);
  if (!cls) return { error: "A sheet made from a class says which class, by its name in the rule book." };
  if (typeof r.level !== "number" || !Number.isInteger(r.level) || r.level < LEVEL_MIN || r.level > LEVEL_MAX) {
    return { error: `A level is a whole number from ${LEVEL_MIN} to ${LEVEL_MAX}.` };
  }
  const path = readPath(r.path);
  const choices = readChoices(r.choices);
  const masteries = choices ? undefined : readPicks({ masteries: r.masteries }).masteries;
  return {
    part: {
      cls,
      level: r.level,
      choices,
      ...(masteries ? { masteries } : {}),
      ...(typeof r.drilled === "string" && WHEN.test(r.drilled) ? { drilled: r.drilled } : {}),
      ...(typeof r.spellsAt === "string" && WHEN.test(r.spellsAt) ? { spellsAt: r.spellsAt } : {}),
      ...(typeof r.cantripsAt === "string" && WHEN.test(r.cantripsAt) ? { cantripsAt: r.cantripsAt } : {}),
      ...pickedOf(r.pickedAt),
      ...(path ? { path } : {}),
    },
    feats: readFeats(r.feats),
  };
}

/** Checks what a sheet says it was made from. */
export function readCharacter(raw: unknown): { character: Character | null; error?: string } {
  if (raw === undefined || raw === null) return { character: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { character: null, error: "What the sheet was made from was not understood." };
  const r = raw as Record<string, unknown>;
  const first = classIn(r);
  if ("error" in first) return { character: null, error: first.error };
  const born = readBorn(r.born);
  const { cls, level, choices, path, ...times } = first.part;
  const character: Character = {
    cls,
    level,
    background: idOf(r.background, ["background", OWN_GROUND]),
    species: idOf(r.species, ["species", OWN]),
    choices,
    ...times,
    ...(typeof r.bornAt === "string" && WHEN.test(r.bornAt) ? { bornAt: r.bornAt } : {}),
    ...(typeof r.kin === "string" && ID.test(r.kin) ? { kin: r.kin } : {}),
    ...(born ? { born } : {}),
    ...(first.feats ? { feats: first.feats } : {}),
    ...(path ? { path } : {}),
  };
  if (!Array.isArray(r.also) || r.also.length === 0) return { character };
  const also: OtherClass[] = [];
  for (const item of r.also) {
    const read = classIn((item && typeof item === "object" ? item : {}) as Record<string, unknown>);
    if ("error" in read) return { character: null, error: read.error };
    const key = keyOfClass(read.part.cls);
    if ([character, ...also].some((c) => keyOfClass(c.cls) === key)) return { character: null, error: `The class ${classWord(read.part.cls)} is on the sheet twice. Its levels stand together.` };
    if (!read.part.choices || !choices) return { character: null, error: NEEDS_STEPS };
    also.push({ ...read.part, ...(read.feats ? { feats: read.feats } : {}) });
  }
  const whole: Character = { ...character, also };
  if (totalLevel(whole) > LEVEL_MAX) return { character: null, error: `All their levels together come to ${totalLevel(whole)}, and level ${LEVEL_MAX} is the highest the rule book goes.` };
  whole.order = orderOf({ ...whole, order: (Array.isArray(r.order) ? r.order : []).filter((x): x is string => typeof x === "string") });
  return { character: whole };
}
/** Why a sheet filled in without the steps takes no second class. */
export const NEEDS_STEPS = "Levels in a second class need the choices of the steps, so that the app knows what each class gave. Choose the class again on the sheet and make the choices step by step first.";

/**
 * The choices of a lower level, made to fit the questions of a higher one:
 * what was chosen stays chosen, and each new question starts unanswered.
 * With no choices kept, the higher level starts from the scores the sheet
 * has now, typed in, so that nothing of the sheet is lost.
 */
export function grownChoices(old: MakerChoices | null, plan: MakerPlan, sheetScores?: Record<Ability, number>): MakerChoices {
  const base: MakerChoices = old ?? {
    method: sheetScores ? "own" : "array",
    scores: { ...(sheetScores ?? plan.suggested) },
    raise: null,
    improvements: [],
    classSkills: [],
    speciesSkill: null,
    expertise: [],
    tools: [],
    equipment: [],
    cantrips: [],
    spells: [],
    subclass: false,
    picks: {},
  };
  return {
    ...base,
    scores: { ...base.scores },
    picks: Object.fromEntries(Object.entries(base.picks).map(([id, list]) => [id, [...(list ?? [])]])),
    improvements: plan.improvements.map((_, i) => {
      const pair = base.improvements[i] ?? [];
      return [pair[0] ?? null, pair[1] ?? null];
    }),
    tools: plan.tools.map((_, i) => [...(base.tools[i] ?? [])]),
    equipment: plan.equipment.map((_, i) => base.equipment[i] ?? null),
  };
}

// ---- laying a higher level over a sheet -------------------------------------------------------

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const sameThing = (x: unknown, y: unknown): boolean => JSON.stringify(x) === JSON.stringify(y);

/**
 * A list on the sheet after the change: what the higher level adds is added,
 * what the choices took off again is taken off, and everything else is as
 * the sheet has it now.
 */
function mergedList<T>(mine: readonly T[], before: readonly T[], after: readonly T[], key: (item: T) => string = String): { list: T[]; added: T[]; gone: T[] } {
  const was = new Set(before.map(key));
  const now = new Set(after.map(key));
  const have = new Set(mine.map(key));
  const gone = mine.filter((item) => was.has(key(item)) && !now.has(key(item)));
  const added = after.filter((item) => !was.has(key(item)) && !have.has(key(item)));
  return { list: [...mine.filter((item) => !gone.includes(item)), ...added], added, gone };
}

export interface Leveled {
  sheet: Sheet;
  /** What changed on the sheet, a line each, for the player to read before saving. */
  changes: string[];
}

/**
 * The sheet after going up: `before` and `after` are what the steps make at
 * the old level and at the new one, and the difference between the two is
 * laid over `mine`, the sheet as it stands. A number changed by hand keeps
 * the change and moves by as much as the level moves it. An attack changed by
 * hand is left alone and named, since its numbers cannot be worked out again.
 */
export function sheetAfterLevel(mine: Sheet, before: Sheet, after: Sheet): Leveled {
  const changes: string[] = [];
  const moved = (label: string, was: number, now: number, show: (n: number) => string = String): void => {
    if (was !== now) changes.push(`${label} ${show(was)} to ${show(now)}.`);
  };
  const sheet: Sheet = { ...mine, scores: { ...mine.scores } };

  for (const a of ABILITIES) {
    sheet.scores[a] = clamp(mine.scores[a] + (after.scores[a] - before.scores[a]), SCORE_MIN, SCORE_MAX);
    moved(ABILITY_NAME[a], mine.scores[a], sheet.scores[a]);
  }
  sheet.proficiency = clamp(mine.proficiency + (after.proficiency - before.proficiency), PROFICIENCY_MIN, PROFICIENCY_MAX);
  moved("Proficiency Bonus", mine.proficiency, sheet.proficiency, signed);

  const told = <T>(label: string, m: { added: T[]; gone: T[] }, name: (item: T) => string): void => {
    if (m.added.length > 0) changes.push(`${label} added: ${listed(m.added.map(name))}.`);
    if (m.gone.length > 0) changes.push(`${label} taken off: ${listed(m.gone.map(name))}.`);
  };
  const saves = mergedList(mine.saves, before.saves, after.saves);
  sheet.saves = ABILITIES.filter((a) => saves.list.includes(a));
  told("Saving throws", saves, (a) => ABILITY_NAME[a]);
  const skills = mergedList(mine.skills, before.skills, after.skills);
  sheet.skills = SKILLS.map((s) => s.id).filter((id) => skills.list.includes(id));
  told("Skills", skills, (id) => skillOf(id)?.name ?? id);
  const expertise = mergedList(mine.expertise, before.expertise, after.expertise);
  sheet.expertise = SKILLS.map((s) => s.id).filter((id) => expertise.list.includes(id) && sheet.skills.includes(id));
  told("Expertise", expertise, (id) => skillOf(id)?.name ?? id);
  const tools = mergedList(mine.tools, before.tools, after.tools);
  sheet.tools = TOOLS.map((t) => t.id).filter((id) => tools.list.includes(id));
  told("Tools", tools, (id) => toolOf(id)?.name ?? id);
  const features = mergedList(mine.features ?? [], before.features ?? [], after.features ?? []);
  if (features.list.length > 0) sheet.features = features.list;
  else delete sheet.features;
  told("Features", features, (id) => featureOf(id)?.name ?? id);

  if (after.vitals) {
    const b = before.vitals;
    const n = after.vitals;
    if (mine.vitals && b) {
      const m = mine.vitals;
      const v: Vitals = {
        ...m,
        hpMax: clamp(m.hpMax + (n.hpMax - b.hpMax), HP_LOW, HP_HIGH),
        ac: clamp(m.ac + (n.ac - b.ac), AC_LOW, AC_HIGH),
        speed: clamp(m.speed + (n.speed - b.speed), 0, SPEED_HIGH),
        initiative: clamp(m.initiative + (n.initiative - b.initiative), INITIATIVE_LOW, INITIATIVE_HIGH),
        resist: mergedList(m.resist, b.resist, n.resist).list,
      };
      const dice = m.hitDice ?? null;
      if (dice && n.hitDice) {
        // Counted by size: a level in a class with another die adds one of its own. What was changed by hand stays.
        const was = b.hitDice ? diceKinds(b.hitDice) : [];
        const more = diceKinds(n.hitDice).map((k) => ({ die: k.die, count: k.count - (was.find((x) => x.die === k.die)?.count ?? 0) }));
        const gone = was.filter((k) => !more.some((x) => x.die === k.die)).map((k) => ({ die: k.die, count: -k.count }));
        // A sheet whose one size was changed by hand takes what its own class adds in that size.
        const odd = !dice.kinds && !n.hitDice.kinds && dice.die !== n.hitDice.die;
        const pool = pooledDice([...diceKinds(dice), ...[...more, ...gone].map((k) => (odd ? { ...k, die: dice.die } : k))]);
        if (pool) v.hitDice = { ...pool, count: Math.min(pool.count, HIT_DICE_MOST) };
      } else if (n.hitDice) v.hitDice = { ...n.hitDice };
      moved("Hit Points", m.hpMax, v.hpMax);
      moved("Hit Point Dice", dice?.count ?? 0, v.hitDice?.count ?? 0);
      moved("Armor Class", m.ac, v.ac);
      moved("Initiative", m.initiative, v.initiative, signed);
      moved("Speed", m.speed, v.speed, (x) => `${x} feet`);
      sheet.vitals = v;
    } else {
      sheet.vitals = { ...n };
    }
  }

  const mineAttacks = mine.attacks ?? [];
  const wasAttacks = before.attacks ?? [];
  const nowAttacks = after.attacks ?? [];
  const again: string[] = [];
  const byHand: string[] = [];
  const attacks = mineAttacks.flatMap((attack) => {
    const was = wasAttacks.find((x) => x.name === attack.name);
    const now = nowAttacks.find((x) => x.name === attack.name);
    if (!was) return [attack];
    if (sameThing(attack, was)) {
      if (!now) return [];
      if (!sameThing(now, was)) again.push(now.name);
      return [now];
    }
    if (now && !sameThing(now, was)) byHand.push(attack.name);
    return [attack];
  });
  const newAttacks = nowAttacks.filter((x) => !wasAttacks.some((w) => w.name === x.name) && !mineAttacks.some((m) => m.name === x.name));
  attacks.push(...newAttacks);
  if (attacks.length > 0) sheet.attacks = attacks;
  else delete sheet.attacks;
  if (again.length > 0) changes.push(`Attacks worked out again with the new numbers: ${listed(again)}.`);
  if (newAttacks.length > 0) changes.push(`Attacks added: ${listed(newAttacks.map((x) => x.name))}.`);
  if (byHand.length > 0) {
    changes.push(`${listed(byHand)} ${byHand.length === 1 ? "was" : "were"} changed by hand since ${byHand.length === 1 ? "it was" : "they were"} made, so ${byHand.length === 1 ? "it is" : "they are"} left as ${byHand.length === 1 ? "it is" : "they are"}. Check the numbers under Attacks.`);
  }

  if (after.casting) {
    const n = after.casting;
    const b = before.casting;
    if (mine.casting) {
      const m = mine.casting;
      const spells = mergedList(m.spells, b?.spells ?? [], n.spells, (s) => s.name);
      // A spell both levels have, which the new level casts another way (a Ranger's Hunter's Mark, free more often):
      // the new way, unless the sheet's own was changed by hand.
      spells.list = spells.list.map((s) => {
        const was = b?.spells.find((x) => x.name === s.name);
        const now = n.spells.find((x) => x.name === s.name);
        return was && now && sameThing(s, was) ? now : s;
      });
      const slots = m.slots.map((count, i) => Math.max(0, count + ((n.slots[i] ?? 0) - (b?.slots[i] ?? 0))));
      // A Wizard's spellbook: what the new level adds is added, and what was copied in by hand stays.
      // A sheet from before the app kept one starts from what the choices made of it.
      const inBook = n.spellbook || m.spellbook ? mergedList(m.spellbook ?? b?.spellbook ?? [], b?.spellbook ?? [], n.spellbook ?? []) : null;
      sheet.casting = { ...m, level: n.level, slots, pact: n.pact ? { ...n.pact } : m.pact, spells: spells.list, ...(inBook ? { spellbook: inBook.list } : {}) };
      if (!sameThing(m.slots, slots) || !sameThing(m.pact, sheet.casting.pact)) changes.push(slotWords(sheet.casting));
      if (inBook && inBook.added.length > 0) changes.push(`Into the spellbook: ${listed(inBook.added)}.`);
      if (inBook && inBook.gone.length > 0) changes.push(`Out of the spellbook: ${listed(inBook.gone)}.`);
      told("Spells", spells, (s) => s.name);
    } else {
      // The sheet had no spellcasting on it: what the level comes to is put on whole.
      sheet.casting = { ...n, spells: [...n.spells], ...(n.spellbook ? { spellbook: [...n.spellbook] } : {}) };
      changes.push(slotWords(sheet.casting));
      told("Spells", { added: n.spells, gone: [] }, (s) => s.name);
    }
  }
  return { sheet, changes };
}

// ---- going up one level -------------------------------------------------------------------------

/** What a sheet is said to be made from, as the sheet keeps it. */
export function characterOf(cls: Pick<ClassEntry, "id">, level: number, background: Pick<BackgroundEntry, "id" | "own"> | null, species: Pick<SpeciesEntry, "id"> | null, choices: MakerChoices | null): Character {
  return { cls: cls.id, level: levelIn(level), background: background?.id ?? null, species: species?.id ?? null, choices, ...(background?.own ? { ground: background.own } : {}) };
}

/** The class, background and species a sheet was made from, found again in the rule book and the world, and the book's tables. */
export interface Origin {
  /** The class they began with. */
  cls: ClassEntry;
  /** The classes of the rule book, where those beside the first are found. Left out for somebody of one class who stays so. */
  classes?: readonly ClassEntry[];
  background: BackgroundEntry | null;
  species: SpeciesEntry | null;
  book: MakerBook;
}

/** The origin of a character among the classes of the book. Nothing when the book lacks the class they began with. */
export function originOf(c: Pick<Character, "cls">, classes: readonly ClassEntry[], background: BackgroundEntry | null, species: SpeciesEntry | null, book: MakerBook): Origin | undefined {
  const cls = classes.find((x) => x.id === c.cls);
  return cls && { cls, classes, background, species, book };
}

/** What one more level brings that is worth saying before it is taken. */
export interface LevelNews {
  /** The level being reached. */
  level: number;
  /** The class's features of that level, by name, as its Features table lists them. */
  features: string[];
  /** It is one of the class's Ability Score Improvement levels: the place of that improvement in the plan. Null: it is not. */
  improvement: number | null;
  /** It gives a feat: the improvement or another at one of those levels, or an Epic Boon at level 19. */
  feat: boolean;
  /** How many more skills of the class's list there are to choose. */
  skills: number;
  /** How many more skills Expertise goes to. */
  expertise: number;
  /** How many more cantrips and prepared spells a caster has. */
  cantrips: number;
  prepared: number;
  /** They reach level 3, where a class's subclass is chosen. */
  subclass: boolean;
}

/** `before`: nothing for the first level in a class. */
export function levelNews(cls: ClassEntry, before: MakerPlan | null, after: MakerPlan): LevelNews {
  const more = (now: number | undefined, was: number | undefined): number => Math.max(0, (now ?? 0) - (was ?? 0));
  return {
    level: after.level,
    features: cls.features.filter((f) => f.level === after.level).map((f) => f.name),
    improvement: after.improvements.length > (before?.improvements.length ?? 0) ? after.improvements.length - 1 : null,
    feat: after.improvements.length > (before?.improvements.length ?? 0) || (after.level >= BOON_LEVEL && (before?.level ?? 0) < BOON_LEVEL),
    skills: more(after.classSkills?.count, before?.classSkills?.count),
    expertise: more(after.expertise?.count, before?.expertise?.count),
    cantrips: more(after.spells?.cantrips, before?.spells?.cantrips),
    prepared: more(after.spells?.prepared, before?.spells?.prepared),
    subclass: after.subclass !== null && (before?.subclass ?? null) === null,
  };
}

/** Somebody as they stand, worked out whole: one class or several. Nothing without the choices of the steps. */
export function wholeOf(c: Character, origin: Origin, full: boolean): MadeWhole | undefined {
  return c.choices ? makeWhole(c as Character & { choices: MakerChoices }, origin, { full, had: featsBeside(c) }) : undefined;
}

/** What the steps came to for one of their classes, and for the whole of them. Nothing without the choices of the steps. */
export function madeIn(c: Character, part: Character, origin: Origin, full: boolean): { whole: MadeWhole; made: MadeCharacter } | undefined {
  const next = withPart(c, part);
  const whole = wholeOf(next, origin, full);
  const at = partsOf(next).findIndex((p) => keyOfClass(p.cls) === keyOfClass(part.cls));
  return whole?.parts[at] ? { whole, made: whole.parts[at] } : undefined;
}

/** What one of their classes, or one they do not have yet, asks at a level of it. `cls`: by id. */
export function planIn(c: Character, origin: Origin, cls: string, level: number): { cls: ClassEntry; plan: MakerPlan } | undefined {
  if (keyOfClass(cls) === keyOfClass(c.cls)) return { cls: origin.cls, plan: makerPlan(origin.cls, level, origin.background, origin.species, origin.book) };
  const found = origin.classes?.find((x) => keyOfClass(x.id) === keyOfClass(cls));
  if (!found) return undefined;
  const entry = asOther(found);
  return { cls: entry, plan: makerPlan(entry, level, null, null, origin.book) };
}

export interface LevelUp extends Leveled {
  /** The level reached: the character's, with all their classes together. */
  level: number;
  /** Choices the new level brings that are not made yet, a line each. The level can be taken with these open. */
  open: string[];
  /** Choices that go against the book. The level is not to be taken while there are any. */
  problems: string[];
  /** What is left to do by hand on the sheet, a line each. */
  left: string[];
}

/**
 * One level more for the sheet as it stands (character-creation/level-advancement/gaining-a-level).
 * With the choices of the steps kept, the same steps are worked out at the
 * old level and at the new one, with `choices` as they are answered now, and
 * the difference is laid over the sheet. With none kept, only what the class
 * gives for certain at the new level is added, from the scores the sheet has,
 * and the rest comes back as lines to do by hand.
 *
 * Hit Points go up the fixed way unless `rolled` gives the face the Hit Point
 * Die showed: "Roll that die, add your Constitution modifier to the roll, and
 * add the total (minimum of 1) to your Hit Point maximum."
 */
export function levelUp(mine: Sheet, origin: Origin, choices: MakerChoices | null, opts: { full: boolean; rolled?: number | null; /** The subclass of their world's own they have at the new level. */ own?: OwnSubclass; /** The class the level is taken in, by id, where it is not the one they began with. `choices` are those of that class. */ cls?: string }): LevelUp {
  const { cls, background, species, book } = origin;
  const character = mine.character;
  const none = (problem: string): LevelUp => ({ sheet: mine, changes: [], level: character ? totalLevel(character) : LEVEL_MIN, open: [], problems: [problem], left: [] });
  if (!character) return none("This sheet does not say which class it was made from.");
  if (totalLevel(character) >= LEVEL_MAX) return none(`Level ${LEVEL_MAX} is the highest the rule book goes.`);
  const into = opts.cls ?? character.cls;
  const part = partOf(character, into);
  const from = part?.level ?? 0;
  const to = from + 1;
  if (!part || isMulti(character)) return levelInto(mine, character, origin, choices, { ...opts, cls: into });
  const full = opts.full;
  // What they have from anywhere but their levels: a feat is taken once.
  const had = featsBeside(character);

  let before: Sheet;
  let after: Sheet;
  let open: string[] = [];
  let problems: string[] = [];
  let left: string[];
  let kept: MakerChoices | null = null;
  if (character.choices && choices) {
    const b = makeCharacter(cls, from, background, species, grownChoices(character.choices, makerPlan(cls, from, background, species, book)), book, { full, had, ...(character.own ? { own: character.own } : {}) });
    const own = opts.own ?? character.own;
    const a = makeCharacter(cls, to, background, species, choices, book, { full, had, ...(own ? { own } : {}) });
    before = b.sheet;
    after = a.sheet;
    open = a.open.filter((line) => !b.open.includes(line));
    problems = a.problems;
    left = a.left.filter((line) => !b.left.includes(line));
    kept = choices;
  } else {
    // No choices kept: the scores are the sheet's own, and only what is certain moves.
    const made = { scores: { final: { ...mine.scores }, words: "" } };
    const b = sheetFromClass(cls, from, background, species, { full, made });
    const a = sheetFromClass(cls, to, background, species, { full, made });
    before = b.sheet;
    after = a.sheet;
    left = a.left.filter((line) => line !== "" && !b.left.includes(line));
    const after_ = makerPlan(cls, to, background, species, book);
    const news = levelNews(cls, makerPlan(cls, from, background, species, book), after_);
    if (news.improvement !== null) left.unshift(`Level ${to} is an Ability Score Improvement: raise one score by 2 or two scores by 1 in the boxes below, none above 20, or trade it for another feat.`);
    const kinds = masteryCount(character.cls, to) - masteryCount(character.cls, from);
    if (full && kinds > 0) left.push(`Level ${to} gives the mastery of ${kinds} more ${kinds === 1 ? "kind" : "kinds"} of weapon: choose under Weapon Mastery.`);
    if (news.expertise > 0) left.push(`Level ${to} gives Expertise in ${news.expertise} more ${news.expertise === 1 ? "skill" : "skills"}: tick ${news.expertise === 1 ? "it" : "them"} under Expertise.`);
    if (news.cantrips > 0 || news.prepared > 0) left.push(`Level ${to} gives a caster more spells: add them under Spellcasting.`);
    if (news.subclass && after_.subclass) {
      left.push(`Level 3 is where ${/^[aeiou]/i.test(cls.name) ? "an" : "a"} ${cls.name} chooses a subclass. The rule book prints one, the ${after_.subclass.name}. This sheet was filled without the steps: to take it with its features, choose the class again on the sheet and make the choices step by step.`);
    }
  }

  const die = after.vitals?.hitDice?.die;
  const wrong = die ? rolledWrong(die, opts.rolled) : "";
  if (wrong) problems = [...problems, wrong];
  else if (die) after = withRolled(after, die, opts.rolled);

  const merged = sheetAfterLevel(mine, before, after);
  const changes = [`Level ${from} to ${to}.`, ...merged.changes];
  return {
    sheet: { ...merged.sheet, character: { ...character, level: to, choices: kept } },
    changes,
    level: to,
    open,
    problems,
    left,
  };
}

/** The die rolled at the table in place of the fixed number, for the one level just gained. */
const rolledWrong = (die: number, rolled: number | null | undefined): string => (rolled === undefined || rolled === null || (Number.isInteger(rolled) && rolled >= 1 && rolled <= die) ? "" : `A d${die} Hit Point Die shows a whole number from 1 to ${die}.`);
function withRolled(after: Sheet, die: number, rolled: number | null | undefined): Sheet {
  if (!after.vitals || rolled === undefined || rolled === null) return after;
  const con = abilityModifier(after.scores.con);
  return { ...after, vitals: { ...after.vitals, hpMax: after.vitals.hpMax - (die / 2 + 1 + con) + Math.max(1, rolled + con) } };
}

/**
 * A level for somebody of several classes, or the first in a class they did not begin with
 * (character-creation/multiclassing). `opts.cls`: the class it is taken in.
 */
function levelInto(mine: Sheet, c: Character, origin: Origin, choices: MakerChoices | null, opts: { full: boolean; rolled?: number | null; own?: OwnSubclass; cls: string }): LevelUp {
  const none = (problem: string): LevelUp => ({ sheet: mine, changes: [], level: totalLevel(c), open: [], problems: [problem], left: [] });
  const part = partOf(c, opts.cls);
  const to = (part?.level ?? 0) + 1;
  const plan = planIn(c, origin, opts.cls, to);
  if (!plan) return none("That class is not in the rule book.");
  const why = part ? "" : multiWhy(c, mine.scores, opts.cls);
  if (why) return none(`${/^[AEIOU]/.test(plan.cls.name) ? "An" : "A"} ${plan.cls.name} is not open to them. ${why}`);
  if (!c.choices || !choices) return none(NEEDS_STEPS);
  const own = opts.own ?? part?.own;
  const next = withPart(c, { ...(part ?? { cls: plan.cls.id }), level: to, choices, ...(own ? { own } : {}) } as Character);
  const b = wholeOf(c, origin, opts.full)!;
  const a = wholeOf(next, origin, opts.full)!;
  const die = hitDieOf(plan.cls);
  const wrong = opts.full ? rolledWrong(die, opts.rolled) : "";
  const merged = sheetAfterLevel(mine, b.sheet, wrong || !opts.full ? a.sheet : withRolled(a.sheet, die, opts.rolled));
  // A sheet from before its second class names none of its classes before what is still to choose.
  const first = `${origin.cls.name}. `;
  const asked = b.open.flatMap((line) => [line, `${first}${line}`]);
  const open = a.open.filter((line) => !asked.includes(line));
  return {
    sheet: { ...merged.sheet, character: next },
    changes: [`Level ${totalLevel(c)} to ${totalLevel(next)}: ${plan.cls.name} ${to}.`, ...merged.changes],
    level: totalLevel(next),
    open,
    problems: [...a.problems, ...(wrong ? [wrong] : [])],
    left: [...open.map((line) => `Still to choose. ${line}`), ...a.left.filter((line) => !line.startsWith("Still to choose. ") && !b.left.includes(line))],
  };
}

// ---- a subclass of the world's own ------------------------------------------------------------

/** Which subclass someone has: the one the book prints, one of the world's own with its choices, or none yet. */
export interface Taken {
  printed: boolean;
  path?: Path;
  own?: OwnSubclass;
}
export const takenOf = (c: Pick<Character, "choices" | "path" | "own"> | null | undefined): Taken =>
  c?.path ? { printed: false, path: c.path, ...(c.own ? { own: c.own } : {}) } : { printed: c?.choices?.subclass === true };

const withTaken = (c: Character, t: Taken): Character => {
  const { path: _path, own: _own, ...rest } = c;
  return { ...rest, ...(t.path ? { path: t.path } : {}), ...(t.own ? { own: t.own } : {}) };
};

/** What was still to choose, without the line that asks for a subclass once one of the world's own is taken, and with what that one asks. */
export const openWith = (open: readonly string[], t: Taken, asks: readonly string[], /** Its name, where they have more than one class. */ cls = ""): string[] =>
  t.path ? [...open.filter((line) => !line.startsWith(`${cls ? `${cls}. ` : ""}Subclass:`)), ...asks.map((line) => `${t.own?.name ?? "Subclass"}, ${line}.`)] : [...open];

/**
 * The sheet with another subclass. What the book's subclass put into the sheet comes off with it, worked out as going
 * up a level is; one of the world's own is kept beside the sheet's numbers and never put into them.
 */
export function takeSubclass(mine: Sheet, origin: Origin, t: Taken, full: boolean, cls?: string): Sheet {
  const c = mine.character;
  const part = partOf(c, cls ?? c?.cls ?? "");
  if (!c || !part) return mine;
  if (!part.choices || part.choices.subclass === t.printed) return { ...mine, character: withPart(c, withTaken(part, t)) };
  const from = grownIn(c, part, origin);
  const to = withPart(c, withTaken({ ...part, choices: { ...from.choices!, subclass: t.printed } }, t));
  return { ...sheetAfterLevel(mine, wholeOf(withPart(c, from), origin, full)!.sheet, wholeOf(to, origin, full)!.sheet).sheet, character: to };
}
/** One of their classes with its choices made to fit what its level asks. */
function grownIn(c: Character, part: Character, origin: Origin): Character {
  const plan = planIn(c, origin, part.cls, part.level);
  return plan ? { ...part, choices: grownChoices(part.choices, plan.plan) } : part;
}

/**
 * The sheet with other answers to the class's own questions, at the level it has. What the old answers put into the
 * sheet comes off and what the new ones give goes on, worked out as going up a level is, so a number changed by hand
 * keeps its change. A sheet that does not keep the choices of the steps is handed back as it is.
 */
export function withPicks(mine: Sheet, origin: Origin, picks: Picks, full: boolean, cls?: string): Sheet {
  const c = mine.character;
  const part = partOf(c, cls ?? c?.cls ?? "");
  if (!c || !part?.choices) return mine;
  const from = grownIn(c, part, origin);
  const to = withPart(c, { ...part, choices: { ...from.choices!, picks } });
  return { ...sheetAfterLevel(mine, wholeOf(withPart(c, from), origin, full)!.sheet, wholeOf(to, origin, full)!.sheet).sheet, character: to };
}

/** A level gone up with a subclass of the world's own taken, or kept from before. */
export function levelWith(up: LevelUp, t: Taken, asks: readonly string[], /** The class the level was in, by id, where it is not the one they began with. */ cls?: string): LevelUp {
  const c = up.sheet.character;
  const part = partOf(c, cls ?? c?.cls ?? "");
  if (!c || !part) return up;
  return { ...up, sheet: { ...up.sheet, character: withPart(c, withTaken(part, t)) }, open: openWith(up.open, t, asks, isMulti(c) ? classWord(part.cls) : ""), left: t.path ? up.left.filter((line) => !line.startsWith("Level 3 is where")) : up.left };
}

// ---- species a world makes for itself ---------------------------------------------------------

/** The prefix of the id of a species a world made for itself: "own:mossling". */
export const OWN = "own";
export const OWN_SPECIES_MOST = 40;
export const OWN_NAME_MOST = 40;
export const OWN_ABOUT_MOST = 600;
export const OWN_TRAITS_MOST = 12;
export const OWN_TRAIT_MOST = 200;
export const OWN_SPEED_LOW = 5;
export const OWN_SPEED_HIGH = 120;

/**
 * A species a world has that the rule book does not. It has a name and words
 * of its own, and for the rules it plays as one of the book's species, or as
 * none of them.
 */
export interface OwnSpecies {
  /** "own:mossling". Given by the app from the name, and kept when the name changes. */
  id: string;
  name: string;
  /** What they are like, in the world's own words. For the player to read. */
  about: string;
  /** The species of the rule book whose traits they have ("species:elf"). Null: none of the book's. */
  like: string | null;
  /** Walking speed in feet. Null: that of the species they play as, or 30. */
  speed: number | null;
  /** Traits in the world's own words, a line each. They are put on a sheet's notes, and no rule of the app plays them. */
  traits: string[];
}

/** One as a screen sends it: a new one has no id yet. */
export type OwnSpeciesInput = Omit<OwnSpecies, "id"> & { id?: string };

const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .normalize("NFKD")
    // The marks an accented letter comes apart into go, and the letter stays.
    .replace(/\p{M}+/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "species";

/** Checks a world's own species as they came from outside. `bookIds` are the ids of the rule book's species. */
export function readOwnSpecies(raw: unknown, bookIds: readonly string[]): { species: OwnSpecies[]; error?: string } {
  if (!Array.isArray(raw)) return { species: [], error: "The species of a world come as a list." };
  if (raw.length > OWN_SPECIES_MOST) return { species: [], error: `A world keeps ${OWN_SPECIES_MOST} species of its own at most.` };
  const out: OwnSpecies[] = [];
  const names = new Set<string>();
  const ids = new Set<string>();
  for (const item of raw) {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.replace(/\s+/g, " ").trim() : "";
    if (!name) return { species: [], error: "A species needs a name." };
    if (name.length > OWN_NAME_MOST) return { species: [], error: `A species' name is ${OWN_NAME_MOST} letters at most.` };
    if (names.has(name.toLowerCase())) return { species: [], error: `There are two species called ${name}.` };
    names.add(name.toLowerCase());
    let like: string | null = null;
    if (r.like !== undefined && r.like !== null && r.like !== "") {
      if (typeof r.like !== "string" || !bookIds.includes(r.like)) return { species: [], error: `${name} can play as one of the rule book's species, or as none of them.` };
      like = r.like;
    }
    let speed: number | null = null;
    if (r.speed !== undefined && r.speed !== null && r.speed !== "") {
      if (typeof r.speed !== "number" || !Number.isInteger(r.speed) || r.speed < OWN_SPEED_LOW || r.speed > OWN_SPEED_HIGH) {
        return { species: [], error: `${name}'s speed should be a whole number of feet from ${OWN_SPEED_LOW} to ${OWN_SPEED_HIGH}.` };
      }
      speed = r.speed;
    }
    const about = typeof r.about === "string" ? r.about.trim() : "";
    if (about.length > OWN_ABOUT_MOST) return { species: [], error: `What ${name} are like is ${OWN_ABOUT_MOST} letters at most.` };
    const traits = (Array.isArray(r.traits) ? r.traits : [])
      .filter((x): x is string => typeof x === "string")
      .map((x) => x.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (traits.length > OWN_TRAITS_MOST) return { species: [], error: `${name} can have ${OWN_TRAITS_MOST} traits of their own at most.` };
    if (traits.some((t) => t.length > OWN_TRAIT_MOST)) return { species: [], error: `Each trait of ${name} is ${OWN_TRAIT_MOST} letters at most.` };
    // An id that came with it is kept, so a sheet made as this species still finds it after a new name.
    let id = idOf(r.id, [OWN]);
    if (!id || ids.has(id)) {
      const base = `${OWN}:${slugOf(name)}`;
      id = base;
      for (let n = 2; ids.has(id); n += 1) id = `${base}-${n}`;
    }
    ids.add(id);
    out.push({ id, name, about, like, speed, traits });
  }
  return { species: out };
}

/**
 * A world's own species as the rules read a species: the traits of the
 * book's species it plays as, under its own name. One that plays as none of
 * the book's has a speed and nothing else the rules know.
 */
export function ownSpeciesEntry(own: OwnSpecies, book: readonly SpeciesEntry[]): SpeciesEntry {
  const base = own.like ? book.find((s) => s.id === own.like) : undefined;
  return {
    id: own.id,
    kind: "species",
    name: own.name,
    section: base?.section ?? "",
    page: base?.page ?? 0,
    creatureType: base?.creatureType ?? "Humanoid",
    size: base?.size ?? "Medium",
    speed: own.speed !== null ? `${own.speed} feet` : (base?.speed ?? "30 feet"),
    traits: base?.traits ?? [],
    like: base ? base.id : null,
    likeName: base?.name,
    ownTraits: own.traits,
  };
}

/** The species a character can be in a world: the rule book's, then the world's own. */
export function speciesIn(book: readonly SpeciesEntry[], own: readonly OwnSpecies[]): SpeciesEntry[] {
  return [...book, ...own.map((o) => ownSpeciesEntry(o, book))];
}

/** "Plays as an Elf, with a speed of 35 feet." for a list of a world's own species. */
export function ownSpeciesWords(own: OwnSpecies, book: readonly SpeciesEntry[]): string {
  const base = own.like ? book.find((s) => s.id === own.like) : undefined;
  const as = base ? `Plays by the rule book's traits of ${/^[aeiou]/i.test(base.name) ? "an" : "a"} ${base.name}` : "Has none of the rule book's traits";
  const speed = own.speed !== null ? `, with a speed of ${own.speed} feet` : "";
  const traits = own.traits.length > 0 ? ` Of their own: ${own.traits.join("; ")}.` : "";
  return `${as}${speed}.${traits}`;
}
