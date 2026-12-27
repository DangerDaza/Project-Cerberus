// Every die the rule book throws goes through here, so that a line can keep
// which dice it was made of and whose they were, and be made again with one of
// them thrown anew: Heroic Inspiration (character-creation and
// playing-the-game: "you can expend it to reroll any die immediately after
// rolling it, and you must use the new roll").
//
// A line is made in one go, from beginRoll to writeRoll, and nothing waits in
// between, so one tape is all that is ever open.

import { INSPIRATION } from "../../shared/rulebook-classes.ts";
import { againWords, type Rolled, type Tape } from "../../shared/rulebook-inspire.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { MessageRow, WorldDb } from "../db/worlddb.ts";
import { bookDice } from "./light.ts";
import { usesNow } from "./used.ts";

let open: { did: Tape["did"]; request: unknown; dice: Rolled[] } | null = null;
/** While a line is made again: the dice it had, one of them thrown anew, and who spent their Heroic Inspiration on it. */
let again: { dice: Rolled[]; by: { personId: number; who: string; was: number; sides: number; now: number } } | null = null;

/** A line of dice begins: what was asked for, as it was asked. */
export function beginRoll(did: Tape["did"], request: unknown): void {
  open = { did, request, dice: [] };
}

/** A line that is made once and stays as it is. */
export function noTape(): void {
  open = null;
}

/** The dice of the line being made, as they fell so far: what an attack keeps to be made again for a Reaction's answer (attack.ts). */
export const diceSoFar = (): readonly Rolled[] => open?.dice ?? [];

function thrown(who: number, sides: number, fresh: () => number): number {
  // Made again, a line takes the dice it had, each to whoever threw it. One it did not have before is thrown now.
  const at = again ? again.dice.findIndex((d) => d.who === who && d.sides === sides) : -1;
  const n = at >= 0 ? again!.dice.splice(at, 1)[0]!.n : fresh();
  open?.dice.push({ who, sides, n });
  return n;
}
/** Someone's d20. */
export const d20Of = (who: number): number => thrown(who, 20, () => bookDice.d20());
/** Any other die of theirs. */
export const dieOf = (who: number, sides: number): number => thrown(who, sides, () => bookDice.die(sides));

/** Writes the line into the story, with its dice when somebody could still throw one of them again. */
export function writeRoll(world: WorldDb, line: { storyId: number; sceneId: number; text: string; data: DiceRoll }): MessageRow {
  const made = open;
  open = null;
  const by = again?.by;
  const could = [...new Set((made?.dice ?? []).map((d) => d.who))].some((who) => who !== by?.personId && inspired(world, line.storyId, who));
  const data: DiceRoll = {
    ...line.data,
    ...(by ? { inspired: by } : {}),
    ...(made && could ? { tape: { did: made.did, request: made.request, dice: made.dice } } : {}),
  };
  const text = by ? `${line.text} ${againWords(by)}` : line.text;
  return world.addMessage({ storyId: line.storyId, sceneId: line.sceneId, turnId: null, role: "event", kind: "dice", text, data });
}

/** Whether someone has Heroic Inspiration to spend now. */
export function inspired(world: WorldDb, storyId: number, personId: number): boolean {
  const now = usesNow(world, storyId, personId);
  const max = now?.resources.find((r) => r.id === INSPIRATION)?.max ?? 0;
  return !!now && (now.state.spent[INSPIRATION] ?? 0) < max;
}

/** Makes a line again with these dice in place of new ones. */
export function withDice<T>(dice: Rolled[], by: NonNullable<typeof again>["by"], make: () => T): T {
  again = { dice, by };
  try {
    return make();
  } finally {
    again = null;
    open = null;
  }
}
