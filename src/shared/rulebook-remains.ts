// What is left of somebody who died (docs/rulebook.md R273). Of some there is no body: a Gibbering Mouther takes it into
// itself, a Mummy's fist leaves dust, and a fiend that dies away from home is gone in smoke. And out of some bodies
// something rises hours later: a Shadow, or a Zombie that does a Wight's will.
//
// Nothing of it is kept beside the story. How a body went is on the damage that killed them, and what will rise is on the
// line of the blow, with the hour it came (src/server/rulebook/remains.ts).

/** How a body went. */
export type Gone = "eaten" | "dust" | "smoke" | "ichor" | "mist" | "ash" | "away";

const GONE: Readonly<Record<Gone, (who: string) => string>> = {
  eaten: (who) => `Nothing is left of ${who} but what they wore and carried.`,
  dust: (who) => `${who} turns to dust.`,
  smoke: () => "The body disappears in sulfurous smoke.",
  ichor: () => "The body dissolves into ichor.",
  mist: () => "The body dissolves into mist.",
  ash: () => "The body dissolves into ash.",
  away: () => "The body disappears.",
};
export const goneSays = (who: string, gone: Gone): string => GONE[gone](who);

/** Why nothing can be done with the body of whoever has none. */
export const noBody = (who: string): string => `Nothing is left of ${who}'s body.`;

/** Of the words of a stat block's Trait: "its body disappears in sulfurous smoke". */
export const goneAs = (said: string): Gone => (["smoke", "ichor", "mist", "ash"] as const).find((g) => new RegExp(`\\b${g}\\b`).test(said)) ?? "away";

/** What a blow says will come of a Humanoid it kills. */
export interface Rises {
  /** The stat block of what rises. */
  into: string;
  /** How many hours later: so many, or as the dice fall. */
  hours: number | { count: number; sides: number };
  /** It does the will of whoever struck, who can have so many of them at a time and no more. */
  most?: number;
}

/** One that will rise, as the line of the blow keeps it. */
export interface Rising {
  /** Whose body. */
  personId: number;
  who: string;
  into: string;
  /** How many hours after `since`, with the dice thrown. */
  hours: number;
  /** When they died, by the story's clock. */
  since: string;
  /** Whoever killed them, by their name; and how many such they can have under their control, where what rises does their will. */
  by: number;
  byName: string;
  most?: number;
}

/** What the story is told when it comes: a Shadow comes out of the body, and a Zombie is the body itself. */
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const SERVES = new RegExp(
  `A Humanoid slain by this attack rises (\\d+) hours later as an? (\\w+) under the [\\w ]+?'s control, unless the Humanoid is restored to life or its body is destroyed\\. The [\\w ]+? can have no more than (${NUMBERS.join("|")}) \\w+ under its control at a time\\.`,
);
/** What an action's words say rises from whoever it kills (a Wight's Life Drain), or nothing. */
export const risesIn = (text: string): Rises | undefined => ((m) => (m ? { into: m[2]!, hours: Number(m[1]), most: NUMBERS.indexOf(m[3]!) } : undefined))(SERVES.exec(text));

export const risenSays = (r: Pick<Rising, "who" | "into" | "byName" | "most">, name: string): string =>
  r.most === undefined ? `Hours have gone by since ${r.who} fell. Out of the body, ${name} rises.` : `Hours have gone by since ${r.who} fell. The body gets to its feet, dead as it is: it is ${name} now, and does as ${r.byName} wills.`;
