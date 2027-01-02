// Dispel Magic and Remove Curse (docs/rulebook.md R171): what they say and what they ask. What is on somebody, and the
// ending of it, is src/server/rulebook/dispel.ts.

export const DISPEL = "Dispel Magic";
export const UNCURSE = "Remove Curse";

/** "(DC 10 plus that spell’s level)". */
export const DISPEL_BASE = 10;
/** "You automatically end a spell on the target if the spell’s level is equal to or less than the level of the spell slot you use." */
export const dispelEnds = (level: number, slot: number): boolean => level <= slot;

/** The spells whose own words call what they leave a curse. */
const CURSES: readonly string[] = ["Bestow Curse", "Hex"];
export const isCurse = (spell: string): boolean => CURSES.includes(spell);

export const DISPEL_KEEPS =
  "The app ends every spell on whoever it is cast on: at once where the spell's level is no higher than the spell slot, and otherwise on an ability check with the caster's spellcasting ability against 10 plus that spell's level. A spell on several people goes on for the others. A spell's area on the ground, or a thing with magic on it, is ended in the story.";
export const UNCURSE_KEEPS = "The app ends every curse on whoever it is cast on: Bestow Curse, Hex, what the touch of a werewolf or a mummy left in them, and any card with the word curse in it. A cursed item they are attuned to is let go of in the story.";
