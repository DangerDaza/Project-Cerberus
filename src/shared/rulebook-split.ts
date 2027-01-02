// An ooze that comes apart in two: an Ochre Jelly's Split, and a Black Pudding's (docs/rulebook.md R233). What of a
// line sets it off, and how many Hit Points and which size the two halves have. Who the other half is, where it stands
// and when it acts is done in src/server/rulebook/split.ts.
//
// Pure: no database, no AI.

import { bloodied, type BookEvent, type Standing } from "./rulebook-full.ts";
import type { PieceOf } from "./rulebook-play.ts";
import type { Answers } from "./rulebook-retorts.ts";

export type Splits = Extract<Answers, { is: "splits" }>;

interface Stood {
  before: Standing;
  after: Standing;
  max: number;
}

/** What a line of the story says of harm, as far as a split asks. */
export interface HarmLine {
  attack?: { targetId?: number; hit: boolean; damage: readonly { kind: string }[] };
  cast?: { results: readonly { targetId: number; damage: readonly { kind: string }[]; book?: BookEvent; stood?: Stood }[] };
  use?: { personId: number; name: string; results?: readonly { book: BookEvent; stood: Stood }[] };
  book?: BookEvent;
  stood?: Stood;
  fight?: { type: string; next?: string };
}

/**
 * Whether what a line did has somebody come apart: it got at them with damage of one of the kinds, and one they are
 * immune to gets at them too, or it is what made them Bloodied. Either way enough has to be left of them to divide.
 */
export function comesApartAt(line: HarmLine, personId: number, does: Splits): boolean {
  const met: { kinds: string[]; stood?: Stood }[] = [];
  const a = line.attack;
  if (a) {
    if (a.hit && a.targetId === personId) met.push({ kinds: a.damage.map((d) => d.kind), ...(line.stood ? { stood: line.stood } : {}) });
  } else if (line.book?.type === "damage" && line.book.personId === personId) met.push({ kinds: [line.book.kind], ...(line.stood ? { stood: line.stood } : {}) });
  for (const r of line.cast?.results ?? []) if (r.targetId === personId) met.push({ kinds: r.damage.map((d) => d.kind), ...(r.stood ? { stood: r.stood } : {}) });
  for (const r of line.use?.results ?? []) if (r.book.type === "damage" && r.book.personId === personId) met.push({ kinds: [r.book.kind], stood: r.stood });
  return met.some(({ kinds, stood }) => (stood?.after.hp ?? does.least) >= does.least && (kinds.some((k) => does.kinds.includes(k)) || (stood !== undefined && !bloodied(stood.before, stood.max) && bloodied(stood.after, stood.max))));
}

/** Whether the lines of a fight leave somebody with a split still to come. A Reaction is taken at once: the next turn has none for what came before it. */
export function dueToSplit(lines: readonly HarmLine[], personId: number, does: Splits, name: string): boolean {
  let due = false;
  for (const l of lines) {
    const f = l.fight;
    if ((f && f.type !== "join" && f.type !== "side" && !(f.type === "leave" && !f.next)) || (l.use?.personId === personId && l.use.name === name)) due = false;
    if (comesApartAt(l, personId, does)) due = true;
  }
  return due;
}

/** "The original jelly’s Hit Points are divided evenly between the new jellies (round down)." */
export const halfOf = (hp: number): number => Math.floor(hp / 2);

export const splitSays = (who: string, other: string): string => `It comes apart in two, each of them smaller than it was: ${who} and ${other}.`;

export function readPiece(raw: unknown): PieceOf | undefined {
  const { of, by } = (raw ?? {}) as { of?: unknown; by?: unknown };
  const isId = (id: unknown): id is number => typeof id === "number" && Number.isInteger(id) && id > 0;
  return isId(of) ? { of, ...(isId(by) ? { by } : {}) } : undefined;
}
