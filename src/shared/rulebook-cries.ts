// A cry of a stat block that puts heart into one who hears it: a Frost Giant's War Cry (docs/rulebook.md R278). It asks
// for no saving throw, so it is none of the actions of rulebook-acts.ts. It is kept on the sheet beside those, by its
// words, and shares what those have: the button, what a turn pays for it, and how often.
//
// Pure.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";

export interface Cry {
  /** Its name, without how often it can be used. */
  name: string;
  limit?: ActLimit;
  /** The dice of the Temporary Hit Points it gives. */
  gives: { count: number; sides: number; plus: number };
  /** The book's words. */
  text: string;
}

// monsters-a-z/frost-giant
const SAID =
  /^The ([\w -]+?) or one creature of its choice that can see or hear it gains \d+ \((\d+)d(\d+)(?: \+ (\d+))?\) Temporary Hit Points and has Advantage on attack rolls until the start of the \1's next turn\.$/;

/** Reads one, or nothing for any other action. */
export function readCry(act: ActWords): Cry | undefined {
  if (!act.bonus) return undefined;
  const text = words(act.text);
  const m = SAID.exec(text);
  return m ? { ...limitOf(act.name), gives: { count: Number(m[2]), sides: Number(m[3]), plus: Number(m[4] ?? 0) }, text } : undefined;
}

/** Those of a sheet. */
export const criesOf = (sheet: { acts?: readonly ActWords[] }): Cry[] => (sheet.acts ?? []).flatMap((a) => readCry(a) ?? []);

/** Why somebody is not the one it is for, or "". */
export const deafTo = (who: string, from: string): string => `${who} can neither see nor hear ${from}.`;

/** What the line of it says. */
export const crySays = (who: string, target: string): string => (who === target ? `${who} roars, and is ready for anything.` : `${who} roars, and ${target} takes heart from it.`);
