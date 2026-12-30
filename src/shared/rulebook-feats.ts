// Playing by the rule book: the Origin feats someone has beside the one a Human chooses (docs/rulebook.md R88).
//
// An Acolyte and a Sage have Magic Initiate from their background, with its spell list settled and its spells to
// choose (character-origins/character-backgrounds). A Warlock with Lessons of the First Ones gains "one Origin feat of
// your choice" (classes/warlock/eldritch-invocation-options/lessons-of-the-first-ones). What was chosen is kept on the
// sheet as `feats`, one set of answers for each place a feat comes from, in the same shape as a species' answers. What
// it gives is put on the sheet each time it is played (rulebook-played.ts), never written into its numbers.

import { bookFeat, choiceIn, ownFeat, ownFeatChoice, type FeatChoiceOf } from "./rulebook-background.ts";
import { featAsks, readBorn, type Born, type BornAsk, type BornBook, type OriginFeat, type OwnOrigin, type SpellListName } from "./rulebook-born.ts";
import type { Character } from "./rulebook-levels.ts";
import { BOON_LEVEL, LESSONS_MOST } from "./rulebook-classkeys.ts";
import { featEntry, isOrigin, takenFeats } from "./rulebook-featlist.ts";
import { OWN_FEAT, isOwnFeat, ownFeatFeatures, type OwnFeat, type OwnFeatId } from "./rulebook-own-feat.ts";
import { LESSONS, lessonsId } from "./rulebook-picks.ts";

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

type Of = Pick<Character, "background" | "choices" | "feats" | "born" | "ground" | "level" | "ownFeats">;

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
    if (isOwnFeat(id)) return choiceOf(id, c.ownFeats) ? { ...(c.feats?.[from]?.trained ? { trained: c.feats[from].trained } : {}), feat: id } : undefined;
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
export const featsPlayed = (c: Of): Born[] => FEATS_FROM.map((from) => featFrom(c, from)).filter((b): b is Born => b !== undefined);

/** The feats and the spell lists that are taken already by the other places: a second Alert is no feat, and Magic Initiate asks for another list each time. */
export function takenBeside(c: Of, kin: string | undefined, from: FeatFrom | "species"): { feats: string[]; lists: SpellListName[] } {
  const others: Born[] = FEATS_FROM.filter((f) => f !== from).flatMap((f) => featFrom(c, f) ?? []);
  if (from !== "species" && kin === "human" && c.born) others.push(c.born);
  // Alert and Savage Attacker ask nothing, and are taken all the same.
  const book = bookFeat(c)?.book;
  const own = book === "alert" || book === "savage-attacker" ? book : undefined;
  // "Each time you do so, choose a different Origin feat": so not one that another of the Lessons gave, whichever it is.
  const lessons = from !== "species" && lessonsOf(from) > 0 ? LESSONS_FROM.filter((f) => f !== from).flatMap((f) => featFrom(c, f)?.feat ?? []) : [];
  // One of the world's own is taken once, unless it says otherwise.
  const theirs = [...others.map((b) => b.feat), ...takenFeats(c).map((t) => t.taken.id)].filter((id): id is OwnFeatId => isOwnFeat(id) && featEntry(id, c.ownFeats)?.again !== true && (from === "species" || id !== featFrom(c, from)?.feat));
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
export function askedOf(c: Of, kin: string | undefined, from: FeatFrom, book: Omit<BornBook, "background" | "taken">): BornAsk[] {
  const born = featFrom(c, from);
  if (!born) return [];
  let own = from === "background" ? ownFeatChoice(c) : undefined;
  // What the sheet has without it is not offered: a proficiency is had once.
  if (own ??= levelOfFeat(from) > 0 ? choiceOf(born.feat, c.ownFeats) : undefined) return [{ id: "trained", label: own.label, count: own.count, options: own.among.filter((x) => !book.has.includes(x.id)).map((x) => ({ ...x, does: "" })) }];
  return featAsks(born, { ...book, own: ownOrigins(c.ownFeats), taken: takenBeside(c, kin, from) }).filter((a) => lessonsOf(from) > 0 || (a.id !== "feat" && (a.id !== "list" || levelOfFeat(from) > 0)));
}

/**
 * The feats they have from anywhere but their levels, by id: what a feat of a level is held against, since most can be
 * taken only once.
 */
export function featsBeside(c: Of & { species?: string | null; kin?: string }): string[] {
  const kin = c.kin ?? (c.species?.startsWith("species:") ? c.species.slice("species:".length) : undefined);
  const book = bookFeat(c)?.book;
  const human = kin === "human" ? c.born?.feat : undefined;
  const lessons = LESSONS_FROM.flatMap((from) => featFrom(c, from)?.feat ?? []);
  return [...new Set([...(book ? [book] : []), ...(human ? [human] : []), ...lessons])];
}
