// The twelve classes of the rule book, by the word the app knows each by. Apart from what they give
// (rulebook-classes.ts), so that whatever only names a class need not bring all of that along.

export const CLASS_KEYS = ["barbarian", "bard", "cleric", "druid", "fighter", "monk", "paladin", "ranger", "rogue", "sorcerer", "warlock", "wizard"] as const;
export type ClassKey = (typeof CLASS_KEYS)[number];
