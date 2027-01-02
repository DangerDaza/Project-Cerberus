// An action of a stat block as the book prints it, before anything is read out of it: its name, with how often it can
// be used, and its words. What asks for a saving throw is read in rulebook-acts.ts, and what moves somebody for a Bonus
// Action in rulebook-rushes.ts. What answers a blow is read in rulebook-retorts.ts, and
// what a Trait does by itself in rulebook-traits.ts.

/** An action as a sheet keeps it: its name as the book prints it, with how often it can be used, and its words. */
export interface ActWords {
  name: string;
  text: string;
  /** It is printed among its Bonus Actions, and takes that in place of the action (docs/rulebook.md R227). */
  bonus?: true;
  /** It is printed among its Reactions, and waits for what sets it off (docs/rulebook.md R230). */
  reaction?: true;
  /** It is printed among its Traits, and does what it does by itself (docs/rulebook.md R239). */
  trait?: true;
  /** It is one of its Legendary Actions, or says how many of them it has (rulebook-legends.ts; docs/rulebook.md R252). */
  legend?: true;
}

/** Whether a sheet has something its owner can do more often in their own lair (docs/rulebook.md R251). */
export const hasLair = (sheet: { acts?: readonly ActWords[] } | undefined): boolean => (sheet?.acts ?? []).some((a) => / in Lair\)$/.test(words(a.name)));

/** How often it can be used: "Recharge 5-6" comes back on a 5 or a 6, "1/Day" after a Long Rest. `lair`: as often in the lair of whoever has it. */
export type ActLimit = { is: "recharge"; from: number } | { is: "day"; times: number; lair?: number };

/** The book's words without its emphasis, its curly marks and its long dashes. */
export const words = (text: string): string =>
  text
    .replace(/\*/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    // Some breaths of the book begin with a full stop of their own.
    .replace(/^\.\s*/, "");

/** "Fire Breath (Recharge 5-6)" as a name and how often. Anything else in brackets is about when it can be used at all. */
export function limitOf(name: string): { name: string; limit?: ActLimit } {
  const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(words(name));
  if (!m) return { name: words(name) };
  const again = /^Recharge ?(\d)(?:-6)?/.exec(m[2]!);
  const day = /^(\d)\/Day(?:, or (\d)\/Day in Lair)?/.exec(m[2]!);
  return { name: m[1]!, ...(again ? { limit: { is: "recharge" as const, from: Number(again[1]) } } : day ? { limit: { is: "day" as const, times: Number(day[1]), ...(day[2] ? { lair: Number(day[2]) } : {}) } } : {}) };
}
