// Playing by the rule book: the Origin feats someone has beside the one a Human chooses (docs/rulebook.md R88).
//
// An Acolyte and a Sage have Magic Initiate from their background, with its spell list settled and its spells to
// choose (character-origins/character-backgrounds). A Warlock with Lessons of the First Ones gains "one Origin feat of
// your choice" (classes/warlock/eldritch-invocation-options/lessons-of-the-first-ones). What was chosen is kept on the
// sheet as `feats`, one set of answers for each place a feat comes from, in the same shape as a species' answers. What
// it gives is put on the sheet each time it is played (rulebook-played.ts), never written into its numbers.

import { FEAT_OF_BACKGROUND, LIST_OF_BACKGROUND, featAsks, readBorn, type Born, type BornAsk, type BornBook, type OriginFeat, type SpellListName } from "./rulebook-born.ts";
import type { Character } from "./rulebook-levels.ts";

/** Where a feat comes from, beside a species. */
export type FeatFrom = "background" | "lessons";
export const FEATS_FROM: readonly FeatFrom[] = ["background", "lessons"];
export type Feats = Partial<Record<FeatFrom, Born>>;

export const LESSONS = "lessons-of-the-first-ones";

type Of = Pick<Character, "background" | "choices" | "feats" | "born">;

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
  if (from === "lessons") return (c.choices?.picks.invocations ?? []).includes(LESSONS) ? (c.feats?.lessons ?? {}) : undefined;
  const list = LIST_OF_BACKGROUND[c.background ?? ""];
  return list ? { ...c.feats?.background, feat: "magic-initiate", list } : undefined;
}

/** Every feat of theirs the app plays from `feats`. */
export const featsPlayed = (c: Of): Born[] => FEATS_FROM.map((from) => featFrom(c, from)).filter((b): b is Born => b !== undefined);

/** The feats and the spell lists that are taken already by the other places: a second Alert is no feat, and Magic Initiate asks for another list each time. */
export function takenBeside(c: Of, kin: string | undefined, from: FeatFrom | "species"): { feats: OriginFeat[]; lists: SpellListName[] } {
  const others: Born[] = FEATS_FROM.filter((f) => f !== from).flatMap((f) => featFrom(c, f) ?? []);
  if (from !== "species" && kin === "human" && c.born) others.push(c.born);
  const own = FEAT_OF_BACKGROUND[c.background ?? ""];
  return {
    feats: [...(own ? [own] : []), ...others.flatMap((b) => (b.feat === "alert" || b.feat === "savage-attacker" ? [b.feat] : []))],
    lists: others.flatMap((b) => (b.feat === "magic-initiate" && b.list ? [b.list] : [])),
  };
}

/** What is asked about the feat from this place. */
export function askedOf(c: Of, kin: string | undefined, from: FeatFrom, book: Omit<BornBook, "background" | "taken">): BornAsk[] {
  const born = featFrom(c, from);
  if (!born) return [];
  return featAsks(born, { ...book, taken: takenBeside(c, kin, from) }).filter((a) => from === "lessons" || (a.id !== "feat" && a.id !== "list"));
}
