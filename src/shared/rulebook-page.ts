// Playing by the rule book, the Full way: a Warlock's Gift of the Protectors (docs/rulebook.md R93).
//
// classes/warlock/eldritch-invocation-options/gift-of-the-protectors: "A new page appears in your Book of Shadows
// when you conjure it. With your permission, a creature can take an action to write its name on that page, which
// can contain a number of names equal to your Charisma modifier (minimum of one name)."
//
// Nothing about the page is stored. A name is written and erased by a use of the Warlock's, and who is on the page
// is read back from those lines, so Undo takes a name off again. The blow the page answers spends its magic on the
// blow's own line (src/shared/rulebook-full.ts, `endures`), as an Orc's Relentless Endurance is spent.
//
// Pure rules, with no server and no screen in them.

import type { ClassState } from "./rulebook-classes.ts";
import { abilityModifier } from "./rulebook-play.ts";

/** The invocation, and what its magic is counted as: one use, back with a Long Rest. Nothing presses it: the blow it answers spends it. */
export const PAGE = "gift-of-the-protectors";
/** The two uses that change who is on the page. */
export const PAGE_WRITE = "page-write";
export const PAGE_ERASE = "page-erase";
/** "Prerequisite: Level 9+ Warlock, Pact of the Tome Invocation". */
export const PAGE_LEVEL = 9;

/** Whether someone has the page: a Warlock of level 9 or more with the invocation and the pact its Book of Shadows comes from. */
export function hasPage(s: Pick<ClassState, "cls" | "level" | "picks" | "parts"> | null | undefined): boolean {
  if (s?.parts) return s.parts.some(hasPage);
  const mine = s?.picks?.invocations ?? [];
  return /^(?:class:)?warlock$/i.test((s?.cls ?? "").trim()) && (s?.level ?? 0) >= PAGE_LEVEL && mine.includes(PAGE) && mine.includes("pact-of-the-tome");
}

/** How many names the page holds: "a number of names equal to your Charisma modifier (minimum of one name)". */
export const pageRoom = (s: Pick<ClassState, "scores">): number => Math.max(1, abilityModifier(s.scores.cha));

/** What a use's line keeps of the page: who wrote their name on it, or whose name was erased. */
export interface PageChange {
  wrote?: number;
  erased?: number;
}

/** A line of the story, as far as the page goes. */
export interface PageLine {
  use?: { personId: number; page?: PageChange };
}

/** Who is on each Warlock's page now, in the order the names were written, read back from the story's lines. */
export function pageNames(lines: readonly PageLine[]): Map<number, number[]> {
  const pages = new Map<number, number[]>();
  for (const l of lines) {
    const change = l.use?.page;
    if (!change) continue;
    const names = pages.get(l.use!.personId) ?? [];
    const next = change.erased !== undefined ? names.filter((id) => id !== change.erased) : names;
    pages.set(l.use!.personId, change.wrote !== undefined && !next.includes(change.wrote) ? [...next, change.wrote] : next);
  }
  return pages;
}

/** Why a name cannot be written now, or nothing. */
export function cannotWrite(room: number, names: readonly number[], writer: { personId: number; name: string }): string {
  if (names.includes(writer.personId)) return `${writer.name}'s name is on the page already.`;
  if (names.length >= room) return `The page holds ${room === 1 ? "one name" : `${room} names`}, and it is full. Erase one first.`;
  return "";
}

export const pageWrote = (holder: string, writer: { personId: number; name: string }, holderId: number): string =>
  writer.personId === holderId ? `${holder} writes their own name on a page of their Book of Shadows.` : `${writer.name} writes their name on a page of ${holder}'s Book of Shadows.`;
export const pageErased = (holder: string, name: string): string => `${holder} touches ${name}'s name in their Book of Shadows, and it is gone from the page.`;
/** For the player's screen: what the page does for whoever is on it. */
export const pageGuards = (names: readonly string[], room: number, ready: boolean): string =>
  `On the page now: ${names.length === 0 ? "nobody" : names.join(", ")} (${names.length} of ${room}). ${ready ? "The first of them a blow would bring to 0 Hit Points without killing outright drops to 1 instead, once before a Long Rest." : "Its magic is spent until a Long Rest."}`;
