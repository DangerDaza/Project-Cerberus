// Playing by the rule book: the Origin feats someone has beside the one a Human chooses (docs/rulebook.md R88).
//
// An Acolyte and a Sage have Magic Initiate from their background, with its spell list settled and its spells to
// choose (character-origins/character-backgrounds). A Warlock with Lessons of the First Ones gains "one Origin feat of
// your choice" (classes/warlock/eldritch-invocation-options/lessons-of-the-first-ones). What was chosen is kept on the
// sheet as `feats`, one set of answers for each place a feat comes from, in the same shape as a species' answers. What
// it gives is put on the sheet each time it is played (rulebook-played.ts), never written into its numbers.

import { bookFeat, ownFeat, ownFeatChoice } from "./rulebook-background.ts";
import { featAsks, readBorn, type Born, type BornAsk, type BornBook, type OriginFeat, type SpellListName } from "./rulebook-born.ts";
import type { Character } from "./rulebook-levels.ts";

/** Where a feat comes from, beside a species. */
export type FeatFrom = "background" | "lessons";
export const FEATS_FROM: readonly FeatFrom[] = ["background", "lessons"];
export type Feats = Partial<Record<FeatFrom, Born>>;

export const LESSONS = "lessons-of-the-first-ones";

type Of = Pick<Character, "background" | "choices" | "feats" | "born" | "ground">;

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
  if (own) return (born?.trained ?? []).filter((id) => own.among.some((x) => x.id === id)).slice(0, own.count);
  return born?.feat === "skilled" ? (born.trained ?? []) : [];
}

/** What stands over a feat's questions: "Magic Initiate, from being a Sage". `background`: the background's name. */
export function featTitle(c: Of, from: FeatFrom, background: string | undefined): string {
  if (from === "lessons") return "Lessons of the First Ones";
  const feat = ownFeat(c)?.name ?? (bookFeat(c)?.book === "skilled" ? "Skilled" : "Magic Initiate");
  const name = background ?? "initiate";
  return `${feat}, from being ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
}

/** Every feat of theirs the app plays from `feats`. */
export const featsPlayed = (c: Of): Born[] => FEATS_FROM.map((from) => featFrom(c, from)).filter((b): b is Born => b !== undefined);

/** The feats and the spell lists that are taken already by the other places: a second Alert is no feat, and Magic Initiate asks for another list each time. */
export function takenBeside(c: Of, kin: string | undefined, from: FeatFrom | "species"): { feats: OriginFeat[]; lists: SpellListName[] } {
  const others: Born[] = FEATS_FROM.filter((f) => f !== from).flatMap((f) => featFrom(c, f) ?? []);
  if (from !== "species" && kin === "human" && c.born) others.push(c.born);
  // Alert and Savage Attacker ask nothing, and are taken all the same.
  const book = bookFeat(c)?.book;
  const own = book === "alert" || book === "savage-attacker" ? book : undefined;
  return {
    feats: [...(own ? [own] : []), ...others.flatMap((b) => (b.feat === "alert" || b.feat === "savage-attacker" ? [b.feat] : []))],
    lists: others.flatMap((b) => (b.feat === "magic-initiate" && b.list ? [b.list] : [])),
  };
}

/** The places whose feat asks something. In a world played the Light way, which has no spells, only what gives a skill or a tool. */
export const featsAsking = (c: Of, full: boolean): FeatFrom[] => FEATS_FROM.filter((from) => (full ? featFrom(c, from) : from === "background" && featFrom(c, from) && featFrom(c, from)!.feat !== "magic-initiate"));

/** What is asked about the feat from this place. */
export function askedOf(c: Of, kin: string | undefined, from: FeatFrom, book: Omit<BornBook, "background" | "taken">): BornAsk[] {
  const born = featFrom(c, from);
  if (!born) return [];
  const own = from === "background" ? ownFeatChoice(c) : undefined;
  // What the sheet has without it is not offered: a proficiency is had once.
  if (own) return [{ id: "trained", label: own.label, count: own.count, options: own.among.filter((x) => !book.has.includes(x.id)).map((x) => ({ ...x, does: "" })) }];
  return featAsks(born, { ...book, taken: takenBeside(c, kin, from) }).filter((a) => from === "lessons" || (a.id !== "feat" && a.id !== "list"));
}
