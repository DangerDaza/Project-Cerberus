// The Reactions of a stat block that answer a blow by turning it aside: a Bandit Captain's Parry, a Pirate Captain's
// Riposte (docs/rulebook.md R230). They are kept on the sheet beside its other actions, by their words, and each is a
// row of the table every Reaction to a hit is in (rulebook-reactions.ts), so they are offered, paid for and carried out
// as Shield and Uncanny Dodge are.

import { limitOf, words, type ActLimit, type ActWords } from "./rulebook-actwords.ts";

export interface Retort {
  /** Its name, without how often it can be used. */
  name: string;
  limit?: ActLimit;
  /** What it adds to their Armor Class against the blow. */
  guard: number;
  /** The attack of theirs that follows at once, when the blow misses for it. */
  blow?: string;
  /** The book's words. */
  text: string;
}

const IT = "[\\w -]+?";
const TURNS = new RegExp(
  `^Trigger: The ${IT} is hit by a melee attack roll while holding a weapon\\. Response: The ${IT} adds (\\d+) to its AC against that attack, possibly causing it to miss\\.(?: On a miss, the ${IT} makes one (${IT}) attack against the triggering creature if within range\\.)?$`,
);

/** Reads one of them, or nothing when the app does not play it. */
export function readRetort(act: ActWords): Retort | undefined {
  if (!act.reaction) return undefined;
  const text = words(act.text);
  const m = TURNS.exec(text);
  return m ? { ...limitOf(act.name), guard: Number(m[1]), ...(m[2] ? { blow: m[2] } : {}), text } : undefined;
}

const known = new Map<string, Retort | undefined>();
/** Those of a sheet that the app plays. Read once for each, since a fight asks often. */
export function retortsOf(sheet: { acts?: readonly ActWords[] }): Retort[] {
  return (sheet.acts ?? []).flatMap((a) => {
    if (!a.reaction) return [];
    const key = `${a.name}/${a.text}`;
    if (!known.has(key)) known.set(key, readRetort(a));
    return known.get(key) ?? [];
  });
}
