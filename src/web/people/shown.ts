// Which people the wall of portraits shows.

import type { Person } from "../../shared/types.ts";

export type Whose = "all" | Person["role"];

/** Small letters with the accents off, so "rene" finds René. */
const plain = (words: string): string =>
  words
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** The people of a kind whose name, or the line about them, holds every word typed. */
export function peopleShown(people: readonly Person[], find: string, whose: Whose): Person[] {
  const words = plain(find).split(/\s+/).filter(Boolean);
  return people.filter((p) => (whose === "all" || p.role === whose) && words.every((w) => plain(`${p.name} ${p.summary}`).includes(w)));
}
