// A casting without a spell slot that a class feature gives, for the spell the book gives it to and for no other
// (docs/rulebook.md R150). It is counted with the feature, comes back with its rest, and is spent by the casting itself:
// nothing turns into a spell slot on the way.

import type { ClassState } from "./rulebook-classes.ts";
import type { SpellEntry } from "./rulebook.ts";
import { alwaysPrepared, type PickBook } from "./rulebook-picks.ts";

/** What such castings are counted under. */
export const FREE_CASTINGS: ReadonlySet<string> = new Set(["signature-spell-1", "signature-spell-2", "natural-recovery-spell"]);

export interface FreeCasting {
  /** What it is counted under (resourcesOf). */
  id: string;
  feature: string;
  /** One for several spells: whoever casts one of them says that this is the casting it goes on. */
  shared?: true;
  /** The rest it comes back with. */
  back: "a Long Rest" | "a Short or a Long Rest";
}

/**
 * classes/wizard/wizard-class-features/level-20-signature-spells: "you can cast each of them once at level 3 without
 * expending a spell slot."
 * classes/druid/druid-subclass-circle-of-the-land/level-6-natural-recovery: "You can cast one of the level 1+ spells
 * that you have prepared from your Circle Spells feature without expending a spell slot".
 */
export function freeCastingOf(cls: Pick<ClassState, "cls" | "level" | "sub" | "picks" | "parts">, spell: string, book: Pick<PickBook, "spells">): FreeCasting | null {
  if (cls.parts) return cls.parts.map((p) => (p.cls === "" ? null : freeCastingOf(p, spell, book))).find((x) => x !== null) ?? null;
  const always = alwaysPrepared({ cls: cls.cls, level: cls.level, sub: cls.sub, picks: cls.picks ?? {} }, book);
  const same = (name: string): boolean => name.toLowerCase() === spell.toLowerCase();
  // Two spells, each with a casting of its own, in the order they were chosen. `alwaysPrepared` says a spell once, so one
  // mastered as well has no line here, and needs none: it is of another level.
  const which = always.filter((a) => a.from === "Signature Spells").findIndex((a) => same(a.name));
  if (which === 0 || which === 1) return { id: `signature-spell-${which + 1}`, feature: "Signature Spells", back: "a Short or a Long Rest" };
  if (cls.level >= 6 && always.some((a) => a.from === "Circle of the Land Spells" && same(a.name))) return { id: "natural-recovery-spell", feature: "Natural Recovery", shared: true, back: "a Long Rest" };
  return null;
}

// ---- Divine Intervention (docs/rulebook.md R151) -------------------------------------------

/** What Divine Intervention is counted under (resourcesOf). */
export const DIVINE = "divine-intervention";
/** What a Cleric of level 20 can ask for with it. */
export const WISH = "Wish";
/** The highest level of a spell it casts. */
const DIVINE_MOST = 5;

type DivineSpell = Pick<SpellEntry, "name" | "level" | "classes" | "castingTime">;

/**
 * Why Divine Intervention does not cast this spell, or nothing when it does.
 *
 * classes/cleric/cleric-class-features/level-10-divine-intervention: "choose any Cleric spell of level 5 or lower that
 * doesn't require a Reaction to cast."
 * classes/cleric/cleric-class-features/level-20-greater-divine-intervention: "you can choose Wish when you select a spell."
 */
export function notDivine(spell: DivineSpell, level: number): string {
  if (spell.name === WISH) return level >= 20 ? "" : "Divine Intervention casts Wish only for a Cleric of level 20.";
  if (!spell.classes.some((c) => c.toLowerCase() === "cleric")) return `${spell.name} is no Cleric spell, and Divine Intervention casts no other.`;
  if (spell.level > DIVINE_MOST) return `${spell.name} is a level ${spell.level} spell, and Divine Intervention casts none above level ${DIVINE_MOST}.`;
  if (/^reaction/i.test(spell.castingTime)) return `${spell.name} takes a Reaction, and Divine Intervention casts no such spell.`;
  return "";
}

/** Every spell it casts for a Cleric of this level, the lowest first. */
export const divineSpells = <T extends DivineSpell>(level: number, all: readonly T[]): T[] => all.filter((s) => notDivine(s, level) === "").sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

/** How many Long Rests it still waits for: none when it is there to be used. */
export const divineWaits = (spent: Readonly<Record<string, number>>): number => Math.max(0, spent[DIVINE] ?? 0);
