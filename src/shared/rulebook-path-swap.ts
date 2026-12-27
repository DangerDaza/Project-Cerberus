// When what a subclass of the world's own has someone choose may change (docs/rulebook.md R80). The class's own
// choices have the same rule in rulebook-pick-swap.ts; here each subclass's file says it for each of its choices:
//
// - "level": one with each new level. The spells and cantrips a subclass teaches always go by this.
// - "grows": one each time a new level lets them choose more of it.
// - "long" and "short": chosen again after a Long Rest, or after a rest of either kind.
// - nothing said: chosen once. So are the skills and tools a subclass gives.
//
// The subclass itself is chosen once as well. Answering what is still open is free. Pure: the server refuses by it,
// and the sheet and the steps of a new level show by it what can be unticked.

import { pickSwaps, type PickWhen, type Rested } from "./rulebook-pick-swap.ts";
import { pathAsks, type PathAsk } from "./rulebook-subpath.ts";
import { numOf, type OwnSubclass, type Path } from "./rulebook-subclass.ts";
import type { Character } from "./rulebook-levels.ts";
import type { Sheet } from "./rulebook-play.ts";

type Numbers = Pick<Sheet, "scores" | "proficiency" | "character">;
type Book = NonNullable<Parameters<typeof pathAsks>[2]>;
type When = PickWhen | "grows";

/** When one of the subclass's choices may change. */
export function pathWhen(own: OwnSubclass, id: string): When {
  if (own.casting && (id === "cantrips" || id === "spells")) return "level-one";
  const swaps = own.features.flatMap((f) => f.picks ?? []).find((p) => p.id === id)?.swaps;
  return swaps === "grows" ? "grows" : swaps === "level" ? "level-one" : swaps === "long" ? "rest-any" : swaps === "short" ? "short-any" : "never";
}

/** How many times the choice grew on the way from one level to another. */
function grown(own: OwnSubclass, id: string, sheet: Numbers, from: number, to: number): number {
  const count = own.features.flatMap((f) => f.picks ?? []).find((p) => p.id === id)?.count;
  if (count === undefined) return 0;
  const at = (level: number): number => numOf(count, { level, proficiency: sheet.proficiency, scores: sheet.scores });
  let times = 0;
  for (let level = from + 1; level <= to; level++) if (at(level) > at(level - 1)) times++;
  return times;
}

function swapsOf(own: OwnSubclass, id: string, saved: number, sheet: Numbers, from: number, to: number, rested: Rested, at: string | undefined): number {
  const when = pathWhen(own, id);
  return when === "grows" ? grown(own, id, sheet, from, to) : pickSwaps(when, saved, to - from, rested, at);
}

/** Under which name the time of a choice's last change is kept, beside those of the class. */
export const PATH_TIME = "own-";

const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const goneOf = (saved: readonly string[], next: readonly string[]): string[] => saved.filter((x) => !next.includes(x));
const nameIn = (ask: PathAsk, id: string): string => ask.options.find((o) => o.id === id)?.name ?? id;
const called = (ask: PathAsk): string => (ask.id === "cantrips" ? "Cantrips of their subclass" : ask.id === "spells" ? "Spells of their subclass" : ask.feature);

/** A sheet as it is saved, with the subclass its world has for it. */
export interface PathSaved {
  sheet: Numbers;
  own: OwnSubclass;
  path: Path;
}
/** The saved subclass of the world's own, or nothing where there is none or the world no longer has it. */
export function pathSaved(sheet: Numbers | undefined): PathSaved | undefined {
  const c = sheet?.character;
  return sheet && c?.own && c.path && c.level >= 3 ? { sheet, own: c.own, path: c.path } : undefined;
}

/** Why what they chose of their subclass cannot go from what is saved to what is asked, or nothing when it can. */
export function pathSwapProblem(saved: PathSaved, next: Numbers, rested: Rested, book: Book): string {
  const { own, path } = saved;
  const from = saved.sheet.character!.level;
  const to = next.character!.level;
  if (to < 3) return "";
  if (next.character!.path?.id !== own.id) return `A subclass is chosen once, and the rule book has no way to change it. They stay with ${own.name}. Making them anew from their class starts the choice afresh.`;
  for (const ask of pathAsks(own, { ...next, character: { ...next.character!, own } }, book)) {
    const was = path.picks[ask.id] ?? [];
    const gone = goneOf(was, next.character!.path!.picks[ask.id] ?? []);
    const at = saved.sheet.character!.pickedAt?.[PATH_TIME + ask.id];
    const may = swapsOf(own, ask.id, was.length, next, from, to, rested, at);
    if (gone.length <= may) continue;
    const names = gone.map((x) => nameIn(ask, x));
    const stay = `${listed(names)} ${names.length === 1 ? "stays" : "stay"}`;
    const when = pathWhen(own, ask.id);
    if (when === "never") return `${called(ask)}: this is chosen once, and nothing in the subclass changes it. ${stay}.`;
    if (when === "level-one" || when === "grows") {
      if (may > 0) return `${called(ask)}: a new level lets one be replaced, and not more. ${listed(names)} were taken off.`;
      return `${called(ask)}: one is replaced when ${when === "grows" ? "a new level lets them choose more of these" : "they gain a level, and not between levels"}. ${stay} until then.`;
    }
    return `${called(ask)}: this is chosen again when they finish ${when === "short-any" ? "a Short or a Long Rest" : "a Long Rest"}${at ? ", and they have finished none since it was last chosen" : ""}. ${stay} until then.`;
  }
  return "";
}

/** When each choice that goes by a rest last changed, for the sheet to keep. */
export function pathTimes(saved: PathSaved | undefined, next: Character, own: OwnSubclass | undefined, now: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!own || next.path?.id !== own.id) return out;
  const before = saved?.own.id === own.id ? saved : undefined;
  for (const p of own.features.flatMap((f) => f.picks ?? [])) {
    if (p.swaps !== "long" && p.swaps !== "short") continue;
    const is = next.path.picks[p.id] ?? [];
    if (is.length === 0) continue;
    const was = before?.path.picks[p.id] ?? [];
    const time = was.length === 0 || goneOf(was, is).length > 0 ? now : before?.sheet.character?.pickedAt?.[PATH_TIME + p.id];
    if (time) out[PATH_TIME + p.id] = time;
  }
  return out;
}

// ---- what the sheet and a new level show -----------------------------------------------------------

/** One saved choice: its answers, how many may be taken off now and with one level more, and both in words. */
export interface PathHeld {
  saved: string[];
  now: number;
  rising: number;
  says: string;
  saysRising: string;
}
/** What a screen needs to hold someone to the subclass they saved. The server works it out. */
export interface PathHold {
  id: string;
  picks: Record<string, PathHeld>;
}

function words(when: When, may: number, rising: boolean): string {
  if (when === "never") return "Chosen once: it stays as saved.";
  if (when === "level-one") return rising ? "With the new level, one that is saved can be replaced." : "One that is saved can be replaced when they gain a level.";
  if (when === "grows") return may > 0 ? "With more of these to choose, one that is saved can be replaced." : "One that is saved can be replaced when a new level lets them choose more of these.";
  const rest = when === "short-any" ? "a Short or a Long Rest" : "a Long Rest";
  return may > 0 ? `They have finished ${rest}: it can be chosen again.` : `It stays as saved until they finish ${rest}.`;
}

export function pathHold(saved: PathSaved, rested: Rested): PathHold {
  const { own, path, sheet } = saved;
  const level = sheet.character!.level;
  const picks: Record<string, PathHeld> = {};
  for (const ask of pathAsks(own, sheet)) {
    const mine = path.picks[ask.id] ?? [];
    if (mine.length === 0) continue;
    const at = sheet.character!.pickedAt?.[PATH_TIME + ask.id];
    const may = (to: number): number => swapsOf(own, ask.id, mine.length, sheet, level, to, rested, at);
    const when = pathWhen(own, ask.id);
    picks[ask.id] = { saved: [...mine], now: may(level), rising: may(level + 1), says: words(when, may(level), false), saysRising: words(when, may(level + 1), true) };
  }
  return { id: own.id, picks };
}

/** Whether a saved answer can be unticked, with the answers as they stand. One that is not saved yet always can. */
export function canUntickPath(held: PathHeld | undefined, phase: "now" | "rising", mine: readonly string[], option: string): boolean {
  return !held || !held.saved.includes(option) || goneOf(held.saved, mine).length < held[phase];
}
