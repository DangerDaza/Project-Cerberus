// The twelve classes of the rule book, by the word the app knows each by. Apart from what they give
// (rulebook-classes.ts), so that whatever only names a class need not bring all of that along.

export const CLASS_KEYS = ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard"] as const;
export type ClassKey = (typeof CLASS_KEYS)[number];

/** "class:rogue" or "Rogue" gives "rogue"; anything that is no class of the book gives nothing. */
export function classKeyOf(id: string | null | undefined): ClassKey | null {
  const key = (id ?? "").trim().toLowerCase().replace(/^class:/, "");
  return CLASS_KEYS.find((k) => k === key) ?? null;
}

// Two numbers other files count with as they are loaded, so they stand where nothing else has to be loaded first.
/** The level of the Epic Boon feature, which every class has. */
export const BOON_LEVEL = 19;
/** How often Lessons of the First Ones can be taken at most: as many invocations as a Warlock ever has. */
export const LESSONS_MOST = 10;
