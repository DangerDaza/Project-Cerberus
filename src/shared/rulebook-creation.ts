// Making a character on pages of their own, one at a time: which pages there
// are, what is still to choose on each, and what happens to the answers given
// when an earlier one changes. Pure: the pages draw it
// (src/web/rulebook/CreateCharacter.tsx), and the rules themselves are in
// rulebook-maker.ts.
//
// The order is race, class, background, scores, skills, the class's own
// choices, spells, equipment. The background comes before the scores because
// it raises three of them, and before the skills because it gives two.

import type { Ability, BackgroundEntry, ClassEntry, SpeciesEntry } from "./rulebook.ts";
import { bornOpen, type Born, type BornAsk } from "./rulebook-born.ts";
import { speciesKey } from "./rulebook-character.ts";
import { BOON_LEVEL } from "./rulebook-featlist.ts";
import { featsBeside, type Feats } from "./rulebook-feats.ts";
import { SUBCLASS_LEVEL } from "./rulebook-classes.ts";
import { makeCharacter, makerPlan, startChoices, type MadeCharacter, type MakerBook, type MakerChoices, type MakerPlan } from "./rulebook-maker.ts";
import { keptPicks } from "./rulebook-picks.ts";
import { ABILITIES, type SkillId, type ToolId } from "./rulebook-play.ts";
import { bookProblem, savantOf } from "./rulebook-spellbook.ts";
import type { OwnSubclass, Path } from "./rulebook-subclass.ts";

// ---- what has been answered so far ---------------------------------------------------------

/** Everything answered on the pages. The four things a character is made from may still be missing. */
export interface Draft {
  species: SpeciesEntry | null;
  cls: ClassEntry | null;
  level: number;
  background: BackgroundEntry | null;
  /** The choices those four leave. Null until there is a class to ask them of. */
  choices: MakerChoices | null;
  /** One of the world's own subclasses, in place of the book's, with what it lets them choose. */
  path?: { path: Path; own: OwnSubclass } | undefined;
  /** What their species lets them choose. */
  born?: Born | undefined;
  /** What the feats of their background and of an invocation ask. */
  feats?: Feats | undefined;
}

export const newDraft = (): Draft => ({ species: null, cls: null, level: 1, background: null, choices: null });

const same = (x: string, y: string): boolean => x.toLowerCase() === y.toLowerCase();
const sameScores = (x: Record<Ability, number>, y: Record<Ability, number>): boolean => ABILITIES.every((a) => x[a] === y[a]);

/** The plan a draft's class, level, background and species come to. Null without a class. */
export const planOf = (d: Draft, book: MakerBook): MakerPlan | null => (d.cls ? makerPlan(d.cls, d.level, d.background, d.species, book) : null);

export interface MakeOptions {
  /** The world is played the Full way. */
  full: boolean;
}

/** The feats a draft has from anywhere but its levels. */
const featsOfDraft = (d: Draft): string[] =>
  featsBeside({
    cls: d.cls?.id ?? "",
    background: d.background?.id ?? null,
    ...(d.background?.own ? { ground: d.background.own } : {}),
    level: d.level,
    choices: d.choices,
    species: d.species?.id ?? null,
    ...(d.species ? { kin: speciesKey(d.species) } : {}),
    ...(d.born ? { born: d.born } : {}),
    ...(d.feats ? { feats: d.feats } : {}),
  });

/** What a draft comes to as a sheet. Null without a class. */
export const madeOf = (d: Draft, book: MakerBook, opts: MakeOptions): MadeCharacter | null =>
  d.cls && d.choices ? makeCharacter(d.cls, d.level, d.background, d.species, d.choices, book, { full: opts.full, had: featsOfDraft(d), ...(d.path ? { own: d.path.own } : {}) }) : null;

/** The skills and tools that the feats and the species' answers train them in, by id. */
export const trainedBeside = (d: Draft): string[] => [...(d.born?.trained ?? []), ...Object.entries(d.feats ?? {}).flatMap(([from, born]) => (from === "background" ? [] : (born?.trained ?? [])))];

/**
 * The draft with something of it changed. What the change does not touch stays as it was answered; what no longer
 * fits is taken out, so that a change on an earlier page never leaves a broken answer on a later one.
 */
export function changeDraft(was: Draft, patch: Partial<Draft>, book: MakerBook, opts: MakeOptions): Draft {
  const now: Draft = { ...was, ...patch };
  const newClass = now.cls?.id !== was.cls?.id;
  const newBackground = now.background?.id !== was.background?.id;
  const newSpecies = now.species?.id !== was.species?.id;
  if (newSpecies && (now.species ? speciesKey(now.species) : "") !== (was.species ? speciesKey(was.species) : "")) now.born = undefined;
  if (newBackground && now.feats?.background) {
    const { background: _gone, ...rest } = now.feats;
    now.feats = Object.keys(rest).length > 0 ? rest : undefined;
  }
  if (newClass || now.level < SUBCLASS_LEVEL) now.path = undefined;

  const plan = planOf(now, book);
  if (!plan || !now.cls) return { ...now, choices: null };
  const before = planOf(was, book);
  if (!now.choices || !before) return settled({ ...now, choices: startChoices(plan) }, book, opts);
  if (newClass || newBackground || newSpecies || now.level !== was.level) now.choices = carried(now.choices, before, plan, { newClass, newBackground });
  return settled(now, book, opts);
}

/** The answers laid over another plan: those of the class go with the class, those of the background with the background. */
function carried(old: MakerChoices, before: MakerPlan, after: MakerPlan, what: { newClass: boolean; newBackground: boolean }): MakerChoices {
  const fresh = startChoices(after);
  const kept = (from: "class" | "background"): boolean => (from === "class" ? !what.newClass : !what.newBackground);
  // Scores nobody has touched follow the new class's suggestion. Any others are the player's.
  const untouched = old.method === "array" && sameScores(old.scores, before.suggested);
  const next: MakerChoices = {
    ...old,
    scores: untouched ? fresh.scores : { ...old.scores },
    raise: what.newBackground ? null : old.raise,
    improvements: after.improvements.map((_, i) => (what.newClass ? [null, null] : [...(old.improvements[i] ?? [null, null])])),
    tools: after.tools.map((t): ToolId[] => {
      const i = before.tools.findIndex((x) => x.from === t.from);
      return i >= 0 && kept(t.from) ? [...(old.tools[i] ?? [])] : [];
    }),
    equipment: after.equipment.map((e) => {
      const i = before.equipment.findIndex((x) => x.from === e.from);
      return i >= 0 && kept(e.from) ? (old.equipment[i] ?? null) : null;
    }),
  };
  // A feat of a level goes with the levels, and with the class: another one has them at other levels.
  const feats = Object.fromEntries(Object.entries(old.feats ?? {}).filter(([at]) => !what.newClass && (after.improvements.includes(Number(at)) || (Number(at) === BOON_LEVEL && after.level >= BOON_LEVEL))));
  if (Object.keys(feats).length > 0) next.feats = feats;
  else delete next.feats;
  if (!what.newClass) return next;
  const { spellbook: _book, ...rest } = next;
  return { ...rest, classSkills: [], expertise: [], cantrips: [], spells: [], subclass: false, picks: {}, ...(fresh.spellbook ? { spellbook: [] } : {}) };
}

/** Takes out every answer that is not one the book allows as things stand now. Scores are left to say what is wrong with them. */
function settled(d: Draft, book: MakerBook, opts: MakeOptions): Draft {
  const plan = planOf(d, book);
  if (!plan || !d.cls || !d.choices) return d;
  let c: MakerChoices = { ...d.choices };
  const beside = trainedBeside(d);

  const from = plan.classSkills;
  c.classSkills = from ? c.classSkills.filter((id) => from.from.includes(id) && !from.given.includes(id) && !beside.includes(id)).slice(0, from.count) : [];
  const taken: readonly SkillId[] = [...c.classSkills, ...(from?.given ?? [])];
  if (c.speciesSkill && (!plan.speciesSkill?.among.includes(c.speciesSkill) || taken.includes(c.speciesSkill) || beside.includes(c.speciesSkill))) c.speciesSkill = null;
  c.tools = plan.tools.map((t, i) => (c.tools[i] ?? []).filter((id) => t.among.includes(id)).slice(0, t.count));
  if (!plan.subclass) c.subclass = false;

  // One answer can open another question, and taking it back closes it: go on until nothing more falls away.
  for (let round = 0; round < 6; round += 1) {
    const made = madeOf({ ...d, choices: { ...c, expertise: [] } }, book, opts)!;
    const picks = keptPicks(made.picks, c.picks);
    const done = JSON.stringify(picks) === JSON.stringify(c.picks);
    c = { ...c, picks };
    if (!done) continue;

    const expert = plan.expertise;
    c.expertise = expert ? c.expertise.filter((id) => made.sheet.skills.includes(id) && (expert.among === null || expert.among.includes(id))).slice(0, expert.count) : [];
    const spells = plan.spells;
    if (!spells) {
      c = { ...c, cantrips: [], spells: [] };
      delete c.spellbook;
      break;
    }
    const theirs = (name: string): boolean => made.always.some((a) => !a.self && same(a.name, name));
    const entry = (name: string) => spells.list.find((s) => same(s.name, name));
    c.cantrips = c.cantrips.filter((n) => entry(n)?.level === 0 && !theirs(n)).slice(0, made.cantrips);
    if (spells.spellbook) {
      const savant = savantOf(plan.subclass !== null && c.subclass, d.path?.own);
      const inBook: string[] = [];
      for (const name of c.spellbook ?? []) {
        if ((entry(name)?.level ?? 0) >= 1 && bookProblem([...inBook, name].map((n) => entry(n)!), plan.level, savant) === "") inBook.push(name);
      }
      c.spellbook = inBook;
    } else delete c.spellbook;
    c.spells = c.spells.filter((n) => (entry(n)?.level ?? 0) >= 1 && !theirs(n) && (!c.spellbook || c.spellbook.some((b) => same(b, n)))).slice(0, spells.prepared);
    break;
  }
  return { ...d, choices: c };
}

// ---- the pages ------------------------------------------------------------------------------

export type PageId = "race" | "born" | "class" | "background" | "scores" | "skills" | "subclass" | "options" | "feats" | "spells" | "gear" | "check";

/** One thing still to choose, and the page it is chosen on. */
export interface OpenChoice {
  page: PageId;
  line: string;
}

const PAGE_OF: readonly [RegExp, PageId][] = [
  [/^Scores:/, "scores"],
  [/^(?:Skills|Expertise|Tools):/, "skills"],
  [/^Subclass:/, "subclass"],
  [/^(?:Spells|Spellbook):/, "spells"],
  [/^Equipment:/, "gear"],
];
/** The page a line of `makeCharacter`'s `open` is answered on. What no other page has is one of the class's own choices. */
export const pageOfLine = (line: string): PageId => PAGE_OF.find(([test]) => test.test(line))?.[1] ?? "options";

/** What the species' questions leave to choose. */
export const bornLines = (asks: readonly BornAsk[], born: Born | undefined): OpenChoice[] => bornOpen(asks, born).map((label) => ({ page: "born", line: `${label}.` }));

/**
 * The pages this character is made on, in order. A page with nothing to ask is not there: a Dwarf has no choice of
 * their own, a Fighter has no spells, and a world played Light keeps neither spells nor equipment.
 */
export function pagesOf(d: Draft, plan: MakerPlan | null, asks: { born: number; options: number; feats: number; full: boolean }): PageId[] {
  const pages: PageId[] = ["race"];
  if (asks.born > 0) pages.push("born");
  pages.push("class", "background", "scores");
  if (!plan || !d.background) return [...pages, "check"];
  if (plan.classSkills || plan.speciesSkill || plan.expertise || plan.tools.length > 0) pages.push("skills");
  if (plan.subclass) pages.push("subclass");
  if (asks.options > 0) pages.push("options");
  if (asks.feats > 0) pages.push("feats");
  if (asks.full && plan.spells) pages.push("spells");
  if (asks.full && plan.equipment.length > 0) pages.push("gear");
  return [...pages, "check"];
}

/** What has to be chosen before a page can be shown, in the order the pages ask it. Empty when it can be. */
export function neededFirst(d: Draft, page: PageId): string {
  if (page === "race") return "";
  if (!d.species) return "a race";
  if (page === "born" || page === "class") return "";
  if (!d.cls) return "a class";
  if (page === "background") return "";
  return d.background ? "" : "a background";
}
