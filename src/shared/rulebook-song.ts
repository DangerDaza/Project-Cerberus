// A Harpy's Luring Song (docs/rulebook.md R242), the one action of a stat block that is held with Concentration: while
// she sings, whoever gave in to it is Charmed, can do nothing of their own, and walks to her.
//
// Its words are read here into the action (src/shared/rulebook-acts.ts). What it leaves on somebody is kept as a held
// spell's is, so that the end of her Concentration is the end of it; and how their turns go is the app's to do
// (src/server/rulebook/mind.ts).
//
// Pure.

import type { Given } from "./rulebook-lasting.ts";
import type { Leaves } from "./rulebook-leaves.ts";
import type { Ability } from "./rulebook.ts";
import type { SpellArea } from "./rulebook-zone.ts";

/** monsters-a-z/harpy, its Luring Song. */
const SONG =
  /^The ([\w ]+?) sings a magical melody, which lasts until the \1's Concentration ends on it\. Wisdom Saving Throw: DC (\d+), each (\w+) and (\w+) in a (\d+)-foot Emanation originating from the \1 when the song starts\. Failure: The target has the Charmed condition until the song ends and repeats the save at the end of each of its turns\. While Charmed, the target has the Incapacitated condition and ignores the ([\w ]+?) of other [\w ]+?\. If the target is more than 5 feet from the \1, the target moves on its turn toward the \1 by the most direct route, trying to get within 5 feet of the \1\. It doesn't avoid Opportunity Attacks; however, before moving into damaging terrain \(such as lava or a pit\) and whenever it takes damage from a source other than the \1, the target repeats the save\. Success: The target is immune to this \1's \6 for 24 hours\.$/;

/** What is on whoever gave in to it: all of it goes with the charm. */
const UNDER: readonly Leaves[] = [
  { what: "charmed", until: "fight", again: true, tries: "hurt" },
  { what: "incapacitated", until: "fight", with: "charmed", upon: "charmed" },
  { what: "lured", until: "fight", with: "charmed", upon: "charmed" },
];

export interface Song {
  ability: Ability;
  dc: number;
  who: { is: "area"; area: SpellArea; most: null; kinds: string[] };
  leaves: Leaves[];
  immune: true;
  sings: true;
}

/** What it says, or nothing for any other action. */
export function readSong(text: string): Song | undefined {
  const m = SONG.exec(text);
  if (!m) return undefined;
  return { ability: "wis", dc: Number(m[2]), who: { is: "area", area: { shape: "emanation", feet: Number(m[5]), self: true }, most: null, kinds: [m[3]!, m[4]!] }, leaves: UNDER.map((l) => ({ ...l })), immune: true, sings: true };
}

/** What draws somebody to whoever sings, or nothing. */
export const luredBy = (on: readonly Given[], personId: number): Given | undefined => on.find((g) => g.what === "lured" && g.personId === personId);
/** Whether something on somebody is a song's. */
export const isSung = (on: readonly Given[], g: Pick<Given, "personId" | "by" | "source">): boolean => on.some((x) => x.what === "lured" && x.personId === g.personId && x.by === g.by && x.source === g.source);

/** "The target is immune to this harpy's Luring Song for 24 hours." */
export const PROOF_MINUTES = 24 * 60;
/** What a saving throw that succeeds against it leaves, the first one or one made again. */
export const withstood = (g: Pick<Given, "personId" | "who" | "by" | "source">, since: string | undefined): Given => ({
  what: "unmoved",
  personId: g.personId,
  who: g.who,
  by: g.by,
  source: g.source,
  until: "fight",
  minutes: PROOF_MINUTES,
  ...(since ? { since } : {}),
});

export const followsSays = (who: string, singer: string): string => `${who} hears nothing but ${singer}'s song, and goes to it.`;
/** Before the saving throw that is made again at the edge of what would hurt them. */
export const balksSays = (who: string, areas: readonly string[]): string => `The song leads ${who} straight into ${areas.join(" and ")}.`;
export const followsAlready = (who: string): string => `${who} follows another song already, and hears no second one.`;
export const notSung = (act: string, who: string, kinds: readonly string[]): string => `${act} is for ${kinds.map((k) => `a ${k}`).join(" and ")}, and ${who} is neither.`;
