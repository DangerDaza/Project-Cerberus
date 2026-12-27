// Choosing a sheet's spells by hand: the rule book's spells as one list by
// spell level, each with the start of what the book says it does, and which
// of them someone can be given. Pure: the page draws it, and the server only
// adds the book's words.

import type { SpellEntry } from "./rulebook.ts";
import { SLOT_LEVELS, type Casting } from "./rulebook-spells.ts";

/** A spell as the list shows it: its entry, and the start of what the book says it does. */
export interface SpellListed extends SpellEntry {
  /**
   * The first paragraph of the book's description, in plain words. Where that
   * paragraph only leads into its choices (it ends on a colon), the choices
   * follow, each on a line of its own.
   */
  about: string;
}

/** How often a spell on a sheet is cast, in words: "With a spell slot", "At will", "2 a day". */
export const perName = (per: number): string => (per === 0 ? "With a spell slot" : per === -1 ? "At will" : `${per} a day`);

/** "Cantrips", "Level 3": a spell level as a heading. */
export const spellLevelName = (level: number): string => (level === 0 ? "Cantrips" : `Level ${level}`);

/**
 * The highest level of spell someone can be given to cast this often.
 *
 * With a spell slot (`per` 0) it is the highest level they have a slot of,
 * Pact Magic included: the book casts a spell with a slot of its own level or
 * a higher one, so a level 3 spell is no use to someone whose best slot is
 * level 1. With no slots at all it is 0, and only cantrips are left.
 *
 * At will or by the day no slot is spent, so the slots say nothing. Then it
 * is the highest level of spell a caster of their level casts by the book's
 * own tables: half their level as a caster, rounded up, and 9 at most.
 */
export function spellReach(casting: Pick<Casting, "level" | "slots" | "pact">, per: number): number {
  if (per === 0) {
    let top = 0;
    casting.slots.forEach((n, i) => {
      if (n > 0) top = Math.max(top, i + 1);
    });
    if (casting.pact && casting.pact.count > 0) top = Math.max(top, casting.pact.level);
    return Math.min(SLOT_LEVELS, top);
  }
  return Math.min(SLOT_LEVELS, Math.max(1, Math.ceil(casting.level / 2)));
}

/** In a sentence or two, which spells can be chosen to cast this often, and what would open the rest. */
export function reachWords(casting: Pick<Casting, "level" | "slots" | "pact">, per: number): string {
  const reach = spellReach(casting, per);
  if (per === 0) {
    if (reach === 0) return "They have no spell slots, so only cantrips can be chosen. Give them spell slots on the sheet, and the spells of those levels can be chosen here.";
    if (reach >= SLOT_LEVELS) return `They have a level ${SLOT_LEVELS} spell slot, so a spell of any level can be chosen.`;
    return `Their highest spell slot is level ${reach}, so spells up to level ${reach} can be chosen. A spell is cast with a slot of its own level or a higher one, so the levels above wait until the sheet has a slot for them.`;
  }
  const often = per === -1 ? "At will" : `${per} a day`;
  if (reach >= SLOT_LEVELS) return `${often}, a spell spends no slot. A level ${casting.level} caster can be given a spell of any level this way.`;
  return `${often}, a spell spends no slot. A level ${casting.level} caster can be given spells up to level ${reach} this way, the highest a caster of that level casts by the rule book's tables. "Level as a caster" on the sheet opens the levels above.`;
}

/** Why a spell of this level cannot be chosen, said at the head of its level. Empty when it can. */
export function tooHigh(level: number, casting: Pick<Casting, "level" | "slots" | "pact">, per: number): string {
  if (level === 0 || level <= spellReach(casting, per)) return "";
  if (per === 0) return `Too high for them: it takes a level ${level} spell slot${level < SLOT_LEVELS ? " or a higher one" : ""}, and they have none.`;
  return `Too high for a level ${casting.level} caster.`;
}

/** A name made easy to compare: small letters, no accents, a straight apostrophe. */
export const spellKey = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .trim();

/** The classes whose lists the book's spells are on, in the order of the alphabet. */
export function spellClasses(list: readonly Pick<SpellEntry, "classes">[]): string[] {
  return [...new Set(list.flatMap((s) => s.classes))].sort((a, b) => a.localeCompare(b));
}

export interface SpellFilter {
  /** Part of a name, as typed. Empty for every name. */
  find?: string;
  /** A class's name, for the spells on its list only. Empty for every class. */
  cls?: string;
  /** One spell level, 0 for cantrips. Undefined for every level. */
  level?: number;
}

/**
 * The spells as the list sets them out: by spell level, cantrips first, and by
 * name within a level. A level with nothing left in it is left out.
 */
export function spellGroups<T extends Pick<SpellEntry, "name" | "level" | "classes">>(list: readonly T[], filter: SpellFilter = {}): { level: number; spells: T[] }[] {
  const find = spellKey(filter.find ?? "");
  const cls = filter.cls ?? "";
  const out: { level: number; spells: T[] }[] = [];
  for (let level = 0; level <= SLOT_LEVELS; level++) {
    if (filter.level !== undefined && filter.level !== level) continue;
    const spells = list
      .filter((s) => s.level === level && (cls === "" || s.classes.includes(cls)) && (find === "" || spellKey(s.name).includes(find)))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (spells.length > 0) out.push({ level, spells });
  }
  return out;
}
