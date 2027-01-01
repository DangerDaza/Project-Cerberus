// Playing by the rule book: the Origin feats someone has beside the one a Human chooses (docs/rulebook.md R88).
//
// An Acolyte and a Sage have Magic Initiate from their background, with its spell list settled and its spells to
// choose (character-origins/character-backgrounds). A Warlock with Lessons of the First Ones gains "one Origin feat of
// your choice" (classes/warlock/eldritch-invocation-options/lessons-of-the-first-ones). What was chosen is kept on the
// sheet as `feats`, one set of answers for each place a feat comes from, in the same shape as a species' answers. What
// it gives is put on the sheet each time it is played (rulebook-played.ts), never written into its numbers.

import { LEVEL_GIVES, bookFeat, choiceIn, ownFeat, ownFeatChoice, type FeatChoiceOf } from "./rulebook-background.ts";
import { featAsks, readBorn, type Born, type BornAsk, type BornBook, type OriginFeat, type OwnOrigin, type SpellListName } from "./rulebook-born.ts";
import type { Character } from "./rulebook-levels.ts";
import { BOON_LEVEL, LESSONS_MOST } from "./rulebook-classkeys.ts";
import { featEntry, isOrigin, takenFeats } from "./rulebook-featlist.ts";
import { OWN_FEAT, isOwnFeat, ownFeatFeatures, type OwnFeat, type OwnFeatId } from "./rulebook-own-feat.ts";
import { isMulti, partsOf, totalLevel } from "./rulebook-multi.ts";
import { LESSONS, lessonsId } from "./rulebook-picks.ts";
import { WEAPONS } from "./rulebook-mastery.ts";
import { SKILLS } from "./rulebook-play.ts";
import { numOf, type SubFeature, type SubGift } from "./rulebook-subclass.ts";
import type { Ability } from "./rulebook.ts";

/**
 * Where a feat comes from, beside a species: a background, each time Lessons of the First Ones was taken, and a level
 * at which an Origin feat was taken in place of an Ability Score Improvement (rulebook-featlist.ts).
 */
export type FeatFrom = "background" | "lessons" | `lessons-${number}` | `level-${number}`;
const LESSONS_FROM: readonly FeatFrom[] = Array.from({ length: LESSONS_MOST }, (_, i): FeatFrom => (i === 0 ? "lessons" : `lessons-${i + 1}`));
const LEVELS_FROM: readonly FeatFrom[] = Array.from({ length: BOON_LEVEL - 3 }, (_, i): FeatFrom => `level-${i + 4}`);
export const FEATS_FROM: readonly FeatFrom[] = ["background", ...LESSONS_FROM, ...LEVELS_FROM];
/** Which of their Lessons a place is, or 0. */
const lessonsOf = (from: FeatFrom): number => LESSONS_FROM.indexOf(from) + 1;
/** The level a place is, or 0. */
export const levelOfFeat = (from: FeatFrom): number => (from.startsWith("level-") ? Number(from.slice("level-".length)) : 0);
/** The place of an Origin feat taken with a level. */
export const featAtLevel = (level: number): FeatFrom => `level-${level}`;
export type Feats = Partial<Record<FeatFrom, Born>>;

export { LESSONS };

type Of = Pick<Character, "background" | "choices" | "feats" | "born" | "ground" | "level" | "ownFeats"> & { cls: string; also?: Character["also"]; total?: number };

/** What one of the world's own feats has someone choose, by its id. */
const choiceOf = (id: string | undefined, own: readonly OwnFeat[] | undefined): FeatChoiceOf | undefined => {
  const mine = isOwnFeat(id) ? own?.find((f) => `${OWN_FEAT}:${f.id}` === id) : undefined;
  return mine && choiceIn(ownFeatFeatures(mine, undefined));
};
/** The world's own Origin feats, for the question which one. */
export const ownOrigins = (own: readonly OwnFeat[] | undefined): OwnOrigin[] =>
  (own ?? []).filter((f) => f.kind === "origin").map((f): OwnOrigin => ({ id: `${OWN_FEAT}:${f.id}`, name: f.name, does: f.does, choice: choiceOf(`${OWN_FEAT}:${f.id}`, own) }));

/** Reads what a sheet says was chosen. Nothing chosen gives nothing. */
export function readFeats(raw: unknown): Feats | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Feats = {};
  for (const from of FEATS_FROM) {
    const read = readBorn((raw as Record<string, unknown>)[from]);
    if (read) out[from] = read;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The answers with one place's changed. */
export function featsWith(feats: Feats | undefined, from: FeatFrom, born: Born | undefined): Feats | undefined {
  const { [from]: _was, ...rest } = feats ?? {};
  const next: Feats = born ? { ...rest, [from]: born } : rest;
  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * What they have from this place, with the answers so far. Nothing when the place gives them no feat to choose: answers
 * kept from another background, or from an invocation they gave up, count for nothing.
 */
export function featFrom(c: Of, from: FeatFrom): Born | undefined {
  const nth = lessonsOf(from);
  if (nth > 0) return (c.choices?.picks.invocations ?? []).includes(lessonsId(nth)) ? (c.feats?.[from] ?? {}) : undefined;
  const at = levelOfFeat(from);
  if (at > 0) {
    // Which feat it is stands with the choices of the level. Only the answers to what it asks are kept here.
    const id = takenFeats(c).find((t) => t.level === at)?.taken.id;
    // One of the world's own that has something chosen keeps the answer here too, whatever kind it is.
    if (isOwnFeat(id)) {
      if (!choiceOf(id, c.ownFeats) && !asksOf(c, from)) return undefined;
      const { trained, expert, learned, types, weapons } = c.feats?.[from] ?? {};
      return { ...(trained ? { trained } : {}), ...(expert ? { expert } : {}), ...(learned ? { learned } : {}), ...(types ? { types } : {}), ...(weapons ? { weapons } : {}), feat: id };
    }
    if (!isOrigin(id)) return undefined;
    const { feat: _feat, ...rest } = c.feats?.[from] ?? {};
    return { ...rest, feat: id as OriginFeat };
  }
  const book = bookFeat(c);
  if (book?.book === "magic-initiate") return { ...c.feats?.background, feat: book.book, list: book.list! };
  if (book?.book === "skilled") return { ...(c.feats?.background?.trained ? { trained: c.feats.background.trained } : {}), feat: book.book };
  // A feat of the world's own is named by no id of the book's. What it has them choose is kept as Skilled's answers are.
  return ownFeatChoice(c) ? { ...(c.feats?.background?.trained ? { trained: c.feats.background.trained } : {}) } : undefined;
}

/** The features of the world's own feat taken at a level, as the file has them for the score they raised. */
function levelFeatures(c: Of, from: FeatFrom): { own: OwnFeat; features: SubFeature[] } | undefined {
  const at = levelOfFeat(from);
  const t = at > 0 ? takenFeats(c).find((x) => x.level === at) : undefined;
  return t?.feat.own && { own: t.feat.own, features: ownFeatFeatures(t.feat.own, t.taken.ability) };
}
/** Whether it asks for something besides a skill or a tool. */
const asksOf = (c: Of, from: FeatFrom): boolean => levelFeatures(c, from)?.features.some((f) => LEVEL_GIVES.some((k) => f.gives?.[k] !== undefined)) ?? false;
/** Whether the damage types of the feat from this place are chosen anew as they like, and not for good. */
export const typesAnew = (c: Of, from: FeatFrom): boolean => levelFeatures(c, from)?.features.some((f) => f.gives?.types?.anew) ?? false;
const proficiencyAt = (level: number): number => 2 + Math.floor((level - 1) / 4);
const learnsOf = (c: Of, l: NonNullable<SubGift["learns"]>): number => (typeof l.count === "number" ? l.count : numOf(l.count, { level: totalLevel(c), proficiency: proficiencyAt(totalLevel(c)), scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } }));

/** What the world's own feats taken with levels give that goes by an answer: Expertise, spells and masteries. Each no more than the feat lets them have. */
export function levelGifts(c: Of): { expert: string[]; deepen: string[]; weapons: string[]; spells: { name: string; free: number; ability: Ability }[] } {
  const out: ReturnType<typeof levelGifts> = { expert: [], deepen: [], weapons: [], spells: [] };
  if (isMulti(c)) {
    for (const g of partsOf(c).map(levelGifts)) for (const k of ["expert", "deepen", "weapons", "spells"] as const) out[k].push(...(g[k] as never[]));
    return out;
  }
  for (const { level } of takenFeats(c)) {
    const from = featAtLevel(level);
    const mine = levelFeatures(c, from);
    if (!mine) continue;
    const born = featFrom(c, from);
    for (const { gives: g } of mine.features) {
      if (g?.skills?.deepen) out.deepen.push(...trainedOf(born, c.ownFeats));
      if (g?.expert) out.expert.push(...(born?.expert ?? []).filter((id) => !g.expert!.from || g.expert!.from.some((x) => x === id)).slice(0, g.expert.count));
      if (g?.masters) out.weapons.push(...(born?.weapons ?? []).slice(0, g.masters));
      if (g?.taught) out.spells.push(...g.taught.spells.map(([name, free]) => ({ name, free, ability: g.taught!.by })));
      if (g?.learns) out.spells.push(...(born?.learned ?? []).slice(0, learnsOf(c, g.learns)).map((name) => ({ name, free: g.learns!.free ?? 0, ability: g.learns!.by })));
    }
  }
  return out;
}

/** The skills and tools they chose with a feat of this place and have by it: no more than it lets them, and none it does not offer. */
export function trainedBy(c: Of, from: FeatFrom): string[] {
  const born = featFrom(c, from);
  const own = from === "background" ? ownFeatChoice(c) : undefined;
  if (own) return heldTo(own, born);
  return trainedOf(born, c.ownFeats);
}
const heldTo = (choice: FeatChoiceOf, born: Born | undefined): string[] => (born?.trained ?? []).filter((id) => choice.among.some((x) => x.id === id)).slice(0, choice.count);
/** What a set of answers trains someone in: Skilled's three, or what a feat of the world's own lets them choose. */
export function trainedOf(born: Born | undefined, ownFeats: readonly OwnFeat[] | undefined): string[] {
  if (born?.feat === "skilled") return born.trained ?? [];
  const choice = choiceOf(born?.feat, ownFeats);
  return choice ? heldTo(choice, born) : [];
}

/** What stands over a feat's questions: "Magic Initiate, from being a Sage". `background`: the background's name. */
export function featTitle(c: Of, from: FeatFrom, background: string | undefined): string {
  const nth = lessonsOf(from);
  if (nth > 0) return nth === 1 ? "Lessons of the First Ones" : `Lessons of the First Ones, feat ${nth}`;
  const at = levelOfFeat(from);
  if (at > 0) return `${takenFeats(c).find((t) => t.level === at)?.feat.name ?? "A feat"}, from level ${at}`;
  const feat = ownFeat(c)?.name ?? (bookFeat(c)?.book === "skilled" ? "Skilled" : "Magic Initiate");
  const name = background ?? "initiate";
  return `${feat}, from being ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}

/** Every feat of theirs the app plays from `feats`. */
export const featsPlayed = (c: Of): Born[] => partsOf(c).flatMap((p) => FEATS_FROM.map((from) => featFrom(p, from)).filter((b): b is Born => b !== undefined));

/** The feats and the spell lists that are taken already by the other places, those of their other classes (`beside`) among them: a second Alert is no feat, and Magic Initiate asks for another list each time. */
export function takenBeside(c: Of, kin: string | undefined, from: FeatFrom | "species", beside: readonly Of[] = []): { feats: string[]; lists: SpellListName[] } {
  const others: Born[] = [...FEATS_FROM.filter((f) => f !== from).flatMap((f) => featFrom(c, f) ?? []), ...beside.flatMap(featsPlayed)];
  if (from !== "species" && kin === "human" && c.born) others.push(c.born);
  // Alert and Savage Attacker ask nothing, and are taken all the same.
  const book = bookFeat(c)?.book;
  const own = book === "alert" || book === "savage-attacker" ? book : undefined;
  // "Each time you do so, choose a different Origin feat": so not one that another of the Lessons gave, whichever it is.
  const lessons = from !== "species" && lessonsOf(from) > 0 ? LESSONS_FROM.filter((f) => f !== from).flatMap((f) => featFrom(c, f)?.feat ?? []) : [];
  // One of the world's own is taken once, unless it says otherwise.
  const theirs = [...others.map((b) => b.feat), ...[c, ...beside].flatMap((x) => takenFeats(x).map((t) => t.taken.id))].filter((id): id is OwnFeatId => isOwnFeat(id) && featEntry(id, c.ownFeats)?.again !== true && (from === "species" || id !== featFrom(c, from)?.feat));
  return {
    feats: [...(own ? [own] : []), ...theirs, ...lessons, ...others.flatMap((b) => (b.feat === "alert" || b.feat === "savage-attacker" ? [b.feat] : []))],
    lists: others.flatMap((b) => (b.feat === "magic-initiate" && b.list ? [b.list] : [])),
  };
}

/** The places whose feat asks something. In a world played the Light way, which has no spells, only what gives a skill or a tool. */
export const featsAsking = (c: Of, full: boolean): FeatFrom[] => FEATS_FROM.filter((from) => {
    const born = featFrom(c, from);
    if (!born) return false;
    // A feat of a level that asks nothing has nothing to show here.
    if (levelOfFeat(from) > 0 && (born.feat === "alert" || born.feat === "savage-attacker")) return false;
    return full || (lessonsOf(from) === 0 && born.feat !== "magic-initiate");
  });

/** What is asked about the feat from this place. */
export function askedOf(c: Of, kin: string | undefined, from: FeatFrom, book: Omit<BornBook, "background" | "taken">, beside: readonly Of[] = []): BornAsk[] {
  const born = featFrom(c, from);
  if (!born) return [];
  let own = from === "background" ? ownFeatChoice(c) : undefined;
  // What the sheet has without it is not offered: a proficiency is had once.
  own ??= levelOfFeat(from) > 0 ? choiceOf(born.feat, c.ownFeats) : undefined;
  const expert = book.expert ?? [];
  const asks: BornAsk[] = own ? [{ id: "trained", label: own.label, count: own.count, options: own.among.filter((x) => (own!.deepen ? !expert.includes(x.id) : !book.has.includes(x.id))).map((x) => ({ ...x, does: own!.deepen && book.has.includes(x.id) ? "They are proficient in it: this gives them Expertise." : "" })) }] : [];
  for (const f of levelFeatures(c, from)?.features ?? []) {
    const g = f.gives;
    if (g?.expert) asks.push({ id: "expert", label: `${f.name}: Expertise in ${g.expert.count === 1 ? "a skill" : `${g.expert.count} skills`}`, hint: "One they are proficient in.", count: g.expert.count, options: SKILLS.filter((s) => (g.every || book.has.includes(s.id) || born.trained?.includes(s.id)) && !expert.includes(s.id) && (!g.expert!.from || g.expert!.from.includes(s.id))).map((s) => ({ id: s.id, name: s.name, does: "" })) });
    if (g?.learns) {
      const l = g.learns;
      const count = learnsOf(c, l);
      const free = l.free ? `, and cast ${l.free === 1 ? "once" : `${l.free} times`} before each Long Rest without a spell slot` : "";
      asks.push({ id: "learned", label: `${f.name}: ${count === 1 ? "a spell" : `${count} spells`}`, hint: `Always prepared${free}.`, count, options: book.spells.filter((s) => s.level === l.level && (!l.ritual || s.ritual) && (!l.schools || l.schools.some((x) => x.toLowerCase() === s.school?.toLowerCase()))).map((s) => ({ id: s.name, name: s.name, does: s.school ?? "" })) });
    }
    if (g?.types) asks.push({ id: "types", label: `${f.name}: ${g.types.count === 1 ? "a damage type" : `${g.types.count} damage types`}`, ...(g.types.anew ? { hint: "Chosen anew after each Long Rest." } : {}), count: g.types.count, options: g.types.from.map((k) => ({ id: k, name: k, does: "" })) });
    if (g?.masters) asks.push({ id: "weapons", label: `${f.name}: ${g.masters === 1 ? "a kind of weapon" : `${g.masters} kinds of weapon`}`, hint: "One they are proficient with. It can be changed after a Long Rest.", count: g.masters, options: WEAPONS.map((w) => ({ id: w.name, name: w.name, does: w.mastery })) });
  }
  if (own || asks.length > 0) return asks;
  return featAsks(born, { ...book, own: ownOrigins(c.ownFeats), taken: takenBeside(c, kin, from, beside) }).filter((a) => lessonsOf(from) > 0 || (a.id !== "feat" && (a.id !== "list" || levelOfFeat(from) > 0)));
}

/**
 * The feats they have from anywhere but their levels, by id: what a feat of a level is held against, since most can be
 * taken only once.
 */
export function featsBeside(c: Of & { species?: string | null; kin?: string }): string[] {
  const kin = c.kin ?? (c.species?.startsWith("species:") ? c.species.slice("species:".length) : undefined);
  const book = bookFeat(c)?.book;
  const human = kin === "human" ? c.born?.feat : undefined;
  const lessons = partsOf(c).flatMap((p) => LESSONS_FROM.flatMap((from) => featFrom(p, from)?.feat ?? []));
  return [...new Set([...(book ? [book] : []), ...(human ? [human] : []), ...lessons])];
}
