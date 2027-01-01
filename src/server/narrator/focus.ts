// Who a reply is about. With more people in a story than can be held in mind
// at once, the whole card goes out only for those who matter at this moment,
// and everyone else is a line. Code decides, so the player never has to.

import type { Person } from "../../shared/types.ts";

const TITLES = new Set(
  "the of von van de la old young little big mr mrs ms miss dr sir dame lady lord king queen prince princess aunt uncle captain marshal sergeant inspector colonel general doctor professor master mistress brother sister father mother saint".split(" "),
);

/** The names someone is called by: the whole one, and each word of it that is not a title. */
function namesOf(name: string): string[] {
  const full = name.trim();
  const words = full.split(/\s+/).filter((w) => w.length > 2 && !TITLES.has(w.toLowerCase().replace(/\.$/, "")));
  return [...new Set([full, ...words])].filter(Boolean);
}

/** Where a text last names someone, or -1. Names keep their capital, so "I hope so" is not Hope. */
export function lastNamed(text: string, name: string): number {
  let last = -1;
  for (const n of namesOf(name)) {
    const found = new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu");
    for (const m of text.matchAll(found)) last = Math.max(last, m.index);
  }
  return last;
}

export interface Moment {
  /** Those who could be in focus: present, and not the player's own character. In the order they came into the story. */
  present: readonly Pick<Person, "id" | "name">[];
  /** What the player just wrote, with their private note. */
  said: string;
  /** What a head has chosen to happen now. */
  happens: string;
  /** The narrator's last replies, newest first. */
  replies: readonly string[];
}

/** How many replies back someone who spoke or acted still counts. */
export const LOOK_BACK = 2;

/**
 * The people in focus, most needed first, at most `most` of them: whoever the
 * player named, whoever a head's note is about, whoever acted most recently.
 * Places left over go to the others who are here, so nobody who could be told
 * in full is cut short for nothing.
 */
export function inFocus(m: Moment, most: number): number[] {
  const order: number[] = [];
  const add = (ids: readonly number[]): void => {
    for (const id of ids) if (!order.includes(id)) order.push(id);
  };
  /** Those a text names, the last named first. */
  const named = (text: string): number[] =>
    m.present
      .map((p) => ({ id: p.id, at: lastNamed(text, p.name) }))
      .filter((p) => p.at >= 0)
      .sort((a, b) => b.at - a.at)
      .map((p) => p.id);
  add(named(m.said));
  add(named(m.happens));
  for (const reply of m.replies.slice(0, LOOK_BACK)) add(named(reply));
  add(m.present.map((p) => p.id));
  return order.slice(0, most);
}
