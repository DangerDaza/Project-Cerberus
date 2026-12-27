// A Wizard's spellbook, by the rule book's numbers. Pure.
//
// classes/wizard/wizard-class-features/level-1-spellcasting, "Spellbook":
// "The book contains the level 1+ spells you know. It starts with six level 1
// Wizard spells of your choice." and "Whenever you gain a Wizard level after
// 1, add two Wizard spells of your choice to your spellbook. Each of these
// spells must be of a level for which you have spell slots, as shown in the
// Wizard Features table."
//
// So a book is not just a number of spells: each spell went in at some level,
// and could be no higher than the slots of that level. What is here says what
// the class has put in the book by a level, whether a book as chosen could
// have been filled that way, and what a Wizard may do with it that other
// casters may not (prepare only from it, cast a Ritual straight from it, swap
// one prepared spell after a Short Rest).

import { SPELLBOOK_MOST, slotsFor } from "./rulebook-spells.ts";

/** The class that keeps one, as the tables name it. */
export const BOOK_CLASS = "wizard";

/** "It starts with six level 1 Wizard spells of your choice." */
export const BOOK_START = 6;

/** "Whenever you gain a Wizard level after 1, add two Wizard spells of your choice to your spellbook." */
export const BOOK_EACH_LEVEL = 2;

/** "Detect Magic, Feather Fall, Mage Armor, Magic Missile, Sleep, and Thunderwave are recommended." */
export const BOOK_RECOMMENDED: readonly string[] = ["Detect Magic", "Feather Fall", "Mage Armor", "Magic Missile", "Sleep", "Thunderwave"];

/** How many spells a sheet's book holds at most, the ones copied in by hand among them. */
export const BOOK_MOST = SPELLBOOK_MOST;

/** The school of the Evoker's free spells (classes/wizard/wizard-subclass-evoker/level-3-evocation-savant). */
export const SAVANT_SCHOOL = "Evocation";
/** The level an Evoker has Evocation Savant from. */
export const SAVANT_LEVEL = 3;
/** "Choose two Wizard spells from the Evocation school, each of which must be no higher than level 2". */
export const SAVANT_FIRST = { count: 2, top: 2 } as const;

const LEVELS = 20;
const whole = (level: number): number => Math.min(LEVELS, Math.max(1, Math.round(level) || 1));

/** The highest level of spell a Wizard of this level has spell slots for, by the Wizard Features table. */
export function topSlot(level: number): number {
  const slots = slotsFor(BOOK_CLASS, whole(level))?.slots ?? [];
  return slots.reduce((top, n, i) => (n > 0 ? i + 1 : top), 0);
}

/** One time spells went into the book: at which Wizard level, how many, and what they could be. */
export interface BookGrant {
  at: number;
  count: number;
  /** The highest level a spell added then could have. */
  top: number;
  /** The one school they had to be of, when the grant names one. */
  school?: string;
  from: "class" | "savant";
}

/**
 * Everything the class has put in the book by this level, and an Evoker's
 * Evocation Savant beside it: "whenever you gain access to a new level of
 * spell slots in this class, you can add one Wizard spell from the Evocation
 * school to your spellbook for free. The chosen spell must be of a level for
 * which you have spell slots." The level 2 slots come at the level the feature
 * does, with its two spells "no higher than level 2"; the one spell more is
 * counted from the next new level of slots on.
 */
export function bookGrants(level: number, evoker = false): BookGrant[] {
  const L = whole(level);
  const out: BookGrant[] = [{ at: 1, count: BOOK_START, top: 1, from: "class" }];
  for (let at = 2; at <= L; at++) out.push({ at, count: BOOK_EACH_LEVEL, top: topSlot(at), from: "class" });
  if (evoker && L >= SAVANT_LEVEL) {
    out.push({ at: SAVANT_LEVEL, count: SAVANT_FIRST.count, top: SAVANT_FIRST.top, school: SAVANT_SCHOOL, from: "savant" });
    for (let at = SAVANT_LEVEL + 1; at <= L; at++) {
      if (topSlot(at) > topSlot(at - 1)) out.push({ at, count: 1, top: topSlot(at), school: SAVANT_SCHOOL, from: "savant" });
    }
  }
  return out;
}

/** How many spells the class, and Evocation Savant, have put in the book by this level. */
export function bookSize(level: number, evoker = false): number {
  return bookGrants(level, evoker).reduce((n, g) => n + g.count, 0);
}

/** A spell of the book, with what the numbers go by. */
export interface BookSpell {
  name: string;
  level: number;
  school: string;
}

const times = (n: number, one: string, many: string): string => `${n === 1 ? "one" : n} ${n === 1 ? one : many}`;

/**
 * Whether a book as chosen could have been filled by the class: "" when it
 * could, and otherwise the reason in a sentence. Evocation Savant's free
 * spells are given to the Evocation spells of the highest level first, since
 * that leaves the most room for the rest.
 */
export function bookProblem(spells: readonly BookSpell[], level: number, evoker = false): string {
  const L = whole(level);
  const grants = bookGrants(L, evoker);
  const left = [...spells];
  // Evocation Savant's spells first: each takes the highest Evocation spell it can.
  const savant = grants.filter((g) => g.from === "savant").sort((x, y) => x.top - y.top);
  for (const g of savant) {
    for (let n = 0; n < g.count; n++) {
      let best = -1;
      for (let i = 0; i < left.length; i++) {
        const s = left[i]!;
        if (s.school !== g.school || s.level > g.top) continue;
        if (best < 0 || s.level > left[best]!.level) best = i;
      }
      if (best < 0) break;
      left.splice(best, 1);
    }
  }
  const cls = grants.filter((g) => g.from === "class");
  const free = savant.reduce((n, g) => n + g.count, 0);
  const also = free > 0 ? `, and Evocation Savant adds ${times(free, "Evocation spell", "Evocation spells")} for free` : "";
  const top = topSlot(L);
  const high = spells.find((s) => s.level > top);
  if (high) return `${high.name} is a level ${high.level} spell, and a level ${L} Wizard has no spell slots of that level: "Each of these spells must be of a level for which you have spell slots."`;
  for (let s = 9; s >= 1; s--) {
    const have = left.filter((x) => x.level >= s).length;
    const room = cls.filter((g) => g.top >= s).reduce((n, g) => n + g.count, 0);
    if (have <= room) continue;
    if (s === 1) {
      return `A level ${L} Wizard's spellbook holds ${times(room, "spell", "spells")} from the class: six at level 1${L > 1 ? ` and two for each level since` : ""}${also}. ${spells.length} are chosen. A spell copied into the book in the story is added on the sheet, under Spellcasting.`;
    }
    const since = cls.find((g) => g.top >= s)?.at ?? L;
    return `A level ${L} Wizard's spellbook has room for ${times(room, "spell", "spells")} of level ${s}${s < 9 ? " or higher" : ""}: two for each level from ${since} on, when the spell slots of level ${s} came${also}. ${spells.filter((x) => x.level >= s).length} are chosen.`;
  }
  return "";
}

/** How many more spells the class would still put in the book as chosen. */
export function bookOpen(chosen: number, level: number, evoker = false): number {
  return Math.max(0, bookSize(level, evoker) - chosen);
}

/** What the book holds from the class by this level, in words, for the head of the list. */
export function bookWords(level: number, evoker = false): string {
  const L = whole(level);
  const grants = bookGrants(L, evoker);
  const free = grants.filter((g) => g.from === "savant").reduce((n, g) => n + g.count, 0);
  const cls = bookSize(L, false);
  const top = topSlot(L);
  return `${times(cls, "spell", "spells")}: six of level 1 from the start${L > 1 ? `, and two more for each level since, each of a level they had spell slots for when it went in (level ${top} at most now)` : ""}.${free > 0 ? ` Evocation Savant adds ${times(free, "Evocation spell", "Evocation spells")} for free.` : ""}`;
}

const same = (x: string, y: string): boolean => x.trim().toLowerCase() === y.trim().toLowerCase();

/** A list of spell names as a book keeps it: each once, in the order given, with the first spelling. */
export function bookNames(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (name && !out.some((x) => same(x, name))) out.push(name);
  }
  return out;
}

/** Whether a spell is in a book. */
export function inBook(book: readonly string[] | undefined, name: string): boolean {
  return (book ?? []).some((x) => same(x, name));
}
