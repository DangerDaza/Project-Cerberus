// Changing the weapons someone has the mastery of, which the book allows only
// after a Long Rest (each class's "Weapon Mastery"):
//
// - a Barbarian and a Fighter: "Whenever you finish a Long Rest, you can
//   practice weapon drills and change one of those weapon choices."
// - a Paladin, a Ranger and a Rogue: "Whenever you finish a Long Rest, you can
//   change the kinds of weapons you chose."
//
// Choosing for a place that is still open, at the start or with a new level,
// changes nothing and is free. Pure: the server refuses by it, and the list
// shows by it what can be taken off.

import { classKeyOf } from "./rulebook-classes.ts";
import type { Character } from "./rulebook-levels.ts";
import { masteriesChosen } from "./rulebook-weapon-list.ts";

/** A Long Rest lets this class change one of its weapons, and not all of them. */
export const swapsOne = (cls: string): boolean => ["barbarian", "fighter"].includes(classKeyOf(cls) ?? "");

/** How many of the weapons they have may be changed now. `rested` is when they last finished a Long Rest, in any story of the world. */
export function swapsLeft(saved: Character, rested: string | undefined): number {
  if (!rested || rested <= (saved.drilled ?? "")) return 0;
  return swapsOne(saved.cls) ? 1 : masteriesChosen(saved).length;
}

/** Why a sheet's weapons cannot go from what is saved to what is asked, or nothing when they can. */
export function swapProblem(saved: Character, next: Character, rested: string | undefined): string {
  if (saved.cls !== next.cls) return "";
  const now = masteriesChosen(next);
  const gone = masteriesChosen(saved).filter((id) => !now.includes(id)).length;
  const may = swapsLeft(saved, rested);
  if (gone <= may) return "";
  return may === 0
    ? `The weapons they have the mastery of can be changed after they finish a Long Rest${saved.drilled ? ", and they have finished none since the last time" : ""}.`
    : "A Long Rest lets them change one of the weapons they have the mastery of, and not more.";
}

/** When the weapons were last settled, for the sheet to keep: moved on when one was changed or the first were chosen. */
export function drilledAt(saved: Character | undefined, next: Character, now: string): string | undefined {
  const before = saved && saved.cls === next.cls ? masteriesChosen(saved) : [];
  const after = masteriesChosen(next);
  const settled = before.length === 0 ? after.length > 0 : before.some((id) => !after.includes(id));
  return settled ? now : saved?.drilled;
}

/** What the list of weapons needs to hold them to the saved sheet: which are saved, how many of those may still be changed, and that in words. */
export interface SwapRule {
  saved: string[];
  may: number;
  says: string;
}

export function swapRule(saved: Character, rested: string | undefined): SwapRule | undefined {
  const mine = masteriesChosen(saved);
  if (mine.length === 0) return undefined;
  const may = swapsLeft(saved, rested);
  const says =
    may === 0
      ? "Those already saved can be changed after a Long Rest."
      : swapsOne(saved.cls)
        ? "They have finished a Long Rest: one of those already saved can be changed."
        : "They have finished a Long Rest: any of those already saved can be changed.";
  return { saved: mine, may, says };
}

/** Whether a weapon can be taken off now, with the list as it stands. One not saved yet always can. */
export function canTakeOff(rule: SwapRule | undefined, mine: readonly string[], id: string): boolean {
  if (!rule || !rule.saved.includes(id)) return true;
  return rule.saved.filter((x) => !mine.includes(x)).length < rule.may;
}
