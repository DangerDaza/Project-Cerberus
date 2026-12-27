// When the spells someone chose for their class may change (docs/rulebook.md R83). The owner: "we start with the
// rules as rigid as possible then make them lose not the other way around". Each class says it under "Changing Your
// Prepared Spells" and "Cantrips" (classes/<class>/<class>-class-features/level-1-spellcasting, a Warlock's
// level-1-pact-magic):
//
// - a Cleric, a Druid and a Wizard: "Whenever you finish a Long Rest, you can change your list of prepared spells".
// - a Paladin and a Ranger: "Whenever you finish a Long Rest, you can replace one spell on your list".
// - a Bard, a Sorcerer and a Warlock: "Whenever you gain a Bard level, you can replace one spell on your list".
// - cantrips: "Whenever you gain a Bard level, you can replace one of your cantrips", and the same for a Cleric, a
//   Druid, a Sorcerer and a Warlock; a Wizard's go by the rest: "Whenever you finish a Long Rest, you can replace one
//   of your cantrips from this feature". A Paladin's and a Ranger's are their Fighting Style's: "Whenever you gain a
//   Paladin level, you can replace one of these cantrips".
//
// Choosing for a place that is still open, at the start or with a new level, replaces nothing and is free. Pure: the
// server refuses by it, and the sheet and the questions of a new level show by it what can be taken off.

import { classKeyOf } from "./rulebook-classes.ts";
import { spellKey } from "./rulebook-spell-list.ts";
import type { SheetSpell } from "./rulebook-spells.ts";

/** When a class lets its chosen spells change: any of them or one of them after a Long Rest, or one with each new level. */
export type SwapWhen = "rest-any" | "rest-one" | "level-one";

export const PREPARED_WHEN: Readonly<Record<string, SwapWhen>> = {
  bard: "level-one",
  cleric: "rest-any",
  druid: "rest-any",
  paladin: "rest-one",
  ranger: "rest-one",
  sorcerer: "level-one",
  warlock: "level-one",
  wizard: "rest-any",
};

export const CANTRIP_WHEN: Readonly<Record<string, SwapWhen>> = {
  bard: "level-one",
  cleric: "level-one",
  druid: "level-one",
  paladin: "level-one",
  ranger: "level-one",
  sorcerer: "level-one",
  warlock: "level-one",
  wizard: "rest-one",
};

export type SpellKind = "cantrips" | "spells";

/** The spells of their own choosing that a sheet holds for the class: cantrips, and prepared spells of level 1 and higher. */
export interface Chosen {
  cantrips: string[];
  spells: string[];
}

const same = (a: string, b: string): boolean => spellKey(a) === spellKey(b);
/** Whether a list of spell names holds this one, however it is capitalised. */
export const hasSpell = (list: readonly string[], name: string): boolean => list.some((x) => same(x, name));
const has = hasSpell;

/**
 * What of a sheet's spells is the class's to choose: each spell of the rule book that is cast with a spell slot (a
 * cantrip needs none), and that no feature gives them whatever they choose. A spell cast at will or by the day, as a
 * magic item's is written, is none of the class's, and neither is one the book does not have.
 */
export function chosenOn(spells: readonly SheetSpell[] | undefined, levelOf: (name: string) => number | undefined, always: readonly string[]): Chosen {
  const out: Chosen = { cantrips: [], spells: [] };
  for (const s of spells ?? []) {
    if (s.per !== 0 || s.free || s.born || has(always, s.name)) continue;
    const level = levelOf(s.name);
    if (level === undefined) continue;
    const list = level === 0 ? out.cantrips : out.spells;
    if (!has(list, s.name)) list.push(s.name);
  }
  return out;
}

/** How many of what is saved may be taken off: `gained` is how many levels higher the sheet now is, `at` when the list was last settled. */
export function swapsLeft(when: SwapWhen | undefined, saved: number, gained: number, rested: string | undefined, at: string | undefined): number {
  if (!when) return saved;
  if (when === "level-one") return Math.max(0, gained);
  if (!rested || rested <= (at ?? "")) return 0;
  return when === "rest-one" ? 1 : saved;
}

const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const named = (key: string): string => `${/^[aeiou]/.test(key) ? "an" : "a"} ${key[0]!.toUpperCase()}${key.slice(1)}`;
const upper = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;

const WORDS: Record<SpellKind, { one: string; many: string; stays: string }> = {
  cantrips: { one: "one cantrip", many: "their cantrips", stays: "theirs" },
  spells: { one: "one prepared spell", many: "the spells they have prepared", stays: "prepared" },
};

/** What one question about a change needs. */
export interface SwapAsk {
  /** The class, as "cleric", "class:cleric" or "Cleric". */
  cls: string;
  /** The level saved, and the level the sheet now says. */
  from: number;
  to: number;
  saved: Chosen;
  next: Chosen;
  /**
   * Every spell the sheet now holds, whoever gives it. One of the saved that is still among these was not taken off:
   * a new level can make a spell they chose one they always have prepared.
   */
  held: readonly string[];
  /** When they last finished a Long Rest, in any story of the world. */
  rested?: string | undefined;
  /** When each list was last settled. */
  spellsAt?: string | undefined;
  cantripsAt?: string | undefined;
  /**
   * How many prepared spells of level 1 and higher the sheet may come to at the level it now says, when the app knows
   * what else is theirs: a sheet that keeps the choices of the steps. Left out, nothing is counted. Cantrips are not
   * counted here: a feat's or a Book of Shadows' are written on the sheet beside the class's own.
   */
  most?: number | undefined;
  /** The same at the level saved. A sheet that held more than its number already keeps what it holds, and grows by what a level adds. */
  mostSaved?: number | undefined;
}

function kindProblem(ask: SwapAsk, kind: SpellKind, key: string): string {
  const when = (kind === "spells" ? PREPARED_WHEN : CANTRIP_WHEN)[key];
  if (!when) return "";
  const gone = ask.saved[kind].filter((n) => !has(ask.held, n));
  const at = kind === "spells" ? ask.spellsAt : ask.cantripsAt;
  const gained = ask.to - ask.from;
  const may = swapsLeft(when, ask.saved[kind].length, gained, ask.rested, at);
  const w = WORDS[kind];
  const who = named(key);
  if (gone.length > may) {
    const stay = `${listed(gone)} ${gone.length === 1 ? "stays" : "stay"} ${w.stays} until then.`;
    if (when === "level-one") {
      return may === 0
        ? `${upper(who)} replaces ${w.one} when they gain a level, and not between levels. ${stay}`
        : `A new level lets ${who} replace ${w.one}, and not more: ${listed(gone)} were taken off.`;
    }
    if (may === 0) {
      const since = at ? `, and they have finished none since ${kind === "spells" ? "the list was last changed" : "the last one was replaced"}` : "";
      return `${upper(who)} ${when === "rest-any" ? `changes ${w.many}` : `replaces ${w.one}`} when they finish a Long Rest${since}. ${stay}`;
    }
    return `A Long Rest lets ${who} replace ${w.one}, and not more: ${listed(gone)} were taken off.`;
  }
  const n = ask.next.spells.length;
  if (kind === "spells" && ask.most !== undefined && n > ask.most && n > ask.saved.spells.length && n - ask.saved.spells.length > ask.most - (ask.mostSaved ?? ask.most)) {
    return `${upper(who)} of level ${ask.to} has room for ${ask.most} prepared ${ask.most === 1 ? "spell" : "spells"}, and ${n} are on the sheet. A spell that something else gives them, such as a magic item, is put on the sheet as cast at will or so many times a day.`;
  }
  return "";
}

/** Why a sheet's chosen spells cannot go from what is saved to what is asked, or nothing when they can. */
export function spellSwapProblem(ask: SwapAsk): string {
  const key = classKeyOf(ask.cls);
  if (!key) return "";
  return kindProblem(ask, "spells", key) || kindProblem(ask, "cantrips", key);
}

/**
 * When a list was last settled, for the sheet to keep: moved on when one of it was taken off the sheet or the first
 * were chosen. `held` is every spell the sheet now holds.
 */
export function settledAt(saved: readonly string[] | undefined, next: readonly string[], held: readonly string[], at: string | undefined, now: string): string | undefined {
  const before = saved ?? [];
  const settled = before.length === 0 ? next.length > 0 : before.some((n) => !has(held, n));
  return settled ? now : at;
}

// ---- what the sheet and a new level show -----------------------------------------------------------

/** How many of each list may be taken off. */
export interface SwapMay {
  cantrips: number;
  spells: number;
}

/**
 * What a screen needs to hold a person's chosen spells to their saved sheet: which are saved, how many of those may
 * be taken off now and with one level more, and both in words. The server works it out, with the rule book at hand.
 */
export interface SpellHold {
  cantrips: string[];
  spells: string[];
  now: SwapMay;
  rising: SwapMay;
  says: string;
  saysRising: string;
}

const mayWords = (kind: SpellKind, when: SwapWhen | undefined, may: number, saved: number, rising: boolean): string => {
  if (!when || saved === 0) return "";
  const w = WORDS[kind];
  if (when === "level-one") {
    return rising ? `With the new level, ${w.one} can be replaced.` : `${upper(w.many)} stay as saved until they gain a level, which lets one be replaced.`;
  }
  if (may === 0) return `${upper(w.many)} stay as saved until they finish a Long Rest.`;
  return when === "rest-any" ? `They have finished a Long Rest: ${w.many} can be changed.` : `They have finished a Long Rest: ${w.one} can be replaced.`;
};

/** The hold on one person's chosen spells, or nothing for a class that chooses none. */
export function spellHold(cls: string, saved: Chosen, rested: string | undefined, spellsAt: string | undefined, cantripsAt: string | undefined): SpellHold | undefined {
  const key = classKeyOf(cls);
  if (!key || (!PREPARED_WHEN[key] && !CANTRIP_WHEN[key])) return undefined;
  if (saved.cantrips.length === 0 && saved.spells.length === 0) return undefined;
  const may = (gained: number): SwapMay => ({
    cantrips: swapsLeft(CANTRIP_WHEN[key], saved.cantrips.length, gained, rested, cantripsAt),
    spells: swapsLeft(PREPARED_WHEN[key], saved.spells.length, gained, rested, spellsAt),
  });
  const now = may(0);
  const rising = may(1);
  const words = (m: SwapMay, up: boolean): string =>
    [mayWords("spells", PREPARED_WHEN[key], m.spells, saved.spells.length, up), mayWords("cantrips", CANTRIP_WHEN[key], m.cantrips, saved.cantrips.length, up)].filter(Boolean).join(" ");
  return { cantrips: [...saved.cantrips], spells: [...saved.spells], now, rising, says: words(now, false), saysRising: words(rising, true) };
}

/** Whether a spell can be taken off now, with the list as it stands. One that is not saved yet always can. */
export function canTakeOffSpell(hold: SpellHold | undefined, phase: "now" | "rising", mine: readonly string[], name: string): boolean {
  if (!hold) return true;
  const kind: SpellKind | null = has(hold.cantrips, name) ? "cantrips" : has(hold.spells, name) ? "spells" : null;
  if (!kind) return true;
  const gone = hold[kind].filter((n) => !has(mine, n)).length;
  return gone < hold[phase][kind];
}
