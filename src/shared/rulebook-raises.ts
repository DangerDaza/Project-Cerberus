// The actions of a stat block that raise somebody's spirit out of their body (docs/rulebook.md R258): a Wraith's Create
// Specter. They are kept on the sheet beside the actions of rulebook-acts.ts, by their words, and share what those
// have: the button, and how often.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";
import { noBody } from "./rulebook-remains.ts";
import { reviveWhy, type DeathAge } from "./rulebook-revive.ts";

export interface Raise {
  name: string;
  limit?: ActLimit;
  /** The stat block of what rises. */
  into: string;
  /** How far off the body can lie, in feet. */
  within: number;
  /** How many of them it has under its control at most. */
  most: number;
  /** The book's words. */
  text: string;
}

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const IT = "[\\w -]+?";
const RAISES = new RegExp(
  `^The ${IT} targets a Humanoid corpse within (\\d+) feet of itself that has been dead for no longer than 1 minute\\. The target's spirit rises as a (${IT}) in the space of its corpse or in the nearest unoccupied space\\. ` +
    `The ${IT} is under the ${IT}'s control\\. The ${IT} can have no more than (${NUMBERS.join("|")}) ${IT} under its control at a time\\.$`,
);

/** Reads one of them, or nothing when the app does not play it. */
export function readRaise(act: ActWords): Raise | undefined {
  if (act.bonus || act.reaction || act.trait || act.legend) return undefined;
  const text = words(act.text);
  const m = RAISES.exec(text);
  return m ? { ...limitOf(act.name), into: m[2]!, within: Number(m[1]), most: NUMBERS.indexOf(m[3]!), text } : undefined;
}

export const raisesOf = (sheet: { acts?: readonly ActWords[] }): Raise[] => (sheet.acts ?? []).flatMap((a) => readRaise(a) ?? []);

/** Why nobody's spirit rises from a body, or nothing: "a Humanoid corpse [...] that has been dead for no longer than 1 minute". */
export function bodyWhy(who: string, age: DeathAge | null, was: { humanoid: boolean; risen: boolean }): string {
  if (!age) return `${who} is not dead.`;
  if (!was.humanoid) return `${who} was no Humanoid, and no other spirit answers.`;
  if (age.gone) return noBody(who);
  if (was.risen) return `${who}'s spirit has risen already.`;
  return reviveWhy(who, age) === "" ? "" : `${who} has been dead for longer than a minute.`;
}

/** What its line says: whose spirit it was, and who it does the will of. */
export const raiseSays = (who: string, from: string, risen: string): string => `The spirit of ${from} tears loose from the body and rises as ${risen}, and does as ${who} wills.`;
