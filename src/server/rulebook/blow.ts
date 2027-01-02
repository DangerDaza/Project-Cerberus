// The last blow someone took, for whatever answers one at once: a Stone or a
// Storm Goliath's Reaction (character-origins/character-species/species-descriptions/goliath).
//
// "When you take damage, you can take a Reaction": so it has to be the last
// thing that happened to them, and the story must not have moved on since. In a
// fight a blow can still be answered through the turn of theirs that follows
// it, because the app passes the turn before a player has had the chance. An
// attack that hit is the exception for a Goliath: the app stops at it to ask
// (answer.ts), so `past` says when that moment is over.

import { GIANT, type UseRoll } from "../../shared/rulebook-classes.ts";
import type { BookEvent, Stood } from "../../shared/rulebook-full.ts";
import { SPELL_ANSWER } from "../../shared/rulebook-subplay.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";

export interface Blow {
  /** Who dealt it, or null when nothing says: damage typed in by hand. */
  by: number | null;
  /** Hand to hand or from a distance, when it was an attack roll. */
  how?: "melee" | "ranged";
  /** The attack roll it came of: the dice, and what it came to against what. */
  roll?: { by: number; mode: string; dice: number[]; used: number; total: number; ac: number };
  event: Extract<BookEvent, { type: "damage" }>;
  stood: Stood;
  /** Their own turn has begun since. */
  late: boolean;
  /** An attack in a fight or an enemy's spell, which the app stops at when it can be answered. */
  held?: true;
  /** Something has followed such an attack. */
  past?: true;
  /** What of somebody's own has turned it already, as "own-id/person". */
  used?: string[];
}

const rollOf = (by: number, a: { mode: string; dice: number[]; bonus: number; penalty: number; ac: number }): NonNullable<Blow["roll"]> => {
  const used = a.mode === "advantage" ? Math.max(...a.dice) : a.mode === "disadvantage" ? Math.min(...a.dice) : (a.dice[0] ?? 0);
  return { by, mode: a.mode, dice: a.dice, used, total: used + a.bonus - a.penalty, ac: a.ac };
};

/** Every change to anyone's Hit Points a line holds, in order, with who caused it. */
function changesOf(d: DiceRoll): { by: number | null; how?: "melee" | "ranged"; roll?: Blow["roll"]; book: BookEvent; stood?: Stood }[] {
  const out: ReturnType<typeof changesOf> = [];
  for (const r of d.cast?.results ?? []) if (r.book) out.push({ by: d.cast!.personId, ...(r.attack ? { how: r.attack.how, roll: rollOf(d.cast!.personId, r.attack) } : {}), book: r.book, ...(r.stood ? { stood: r.stood } : {}) });
  for (const r of d.rest?.results ?? []) if (r.book) out.push({ by: null, book: r.book });
  for (const r of d.use?.results ?? []) out.push({ by: d.use!.personId, book: r.book, stood: r.stood });
  // The Death Saving Throw that comes with a turn is no answer to the blow, and the app rolls it before anyone could give one.
  if (d.book && !(d.fight && d.book.type === "death-save")) out.push({ by: d.attack?.personId ?? d.cast?.personId ?? null, ...(d.attack ? { how: d.attack.how, ...(d.attack.hit ? { roll: rollOf(d.attack.personId, d.attack) } : {}) } : {}), book: d.book, ...(d.stood ? { stood: d.stood } : {}) });
  return out;
}

/** A blow once a use has turned it, or null when nothing is left of it. */
function turnedBy(blow: Blow, use: UseRoll): Blow | null {
  const taken = use.left ?? blow.event.taken;
  if (taken <= 0) return null;
  const { roll } = blow;
  const now = use.rollNow;
  return {
    ...blow,
    event: { ...blow.event, taken },
    ...(roll && now ? { roll: { ...roll, mode: now.mode, dice: now.mode === "normal" ? [now.used] : roll.dice, used: now.used, total: roll.total - roll.used + now.used, ac: now.ac } } : {}),
    used: [...(blow.used ?? []), `${use.action}/${use.personId}`],
  };
}

/** The blow someone can still answer now, or null. */
export function blowOn(world: WorldDb, storyId: number, personId: number): Blow | null {
  let blow: Blow | null = null;
  let fighting = false;
  for (const m of world.listMessages(storyId)) {
    const d = m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null;
    if (!d) {
      blow = null;
      continue;
    }
    if (d.fight) fighting = d.fight.type !== "end";
    const was = blow as Blow | null;
    // Something that took no Reaction of theirs has answered it, one of their own or a friend's: what is left of the
    // blow is there still, for the Reaction they have.
    if (d.use?.answered && (d.use.answeredFor ?? d.use.personId) === personId && (d.use.goesOn || d.use.personId !== personId)) {
      blow = was ? turnedBy(was, d.use) : null;
      continue;
    }
    if (was?.held) blow = { ...was, past: true };
    // One Reaction for one blow, whether it was enough or not.
    if (d.use?.personId === personId && d.use.spent.some((s) => s.id === GIANT && s.by > 0)) blow = null;
    if (d.own?.some((o) => o.personId === personId && o.done.some((x) => x.id === SPELL_ANSWER))) blow = null;
    if (d.use?.answered && (d.use.answeredFor ?? d.use.personId) === personId) blow = null;
    for (const c of changesOf(d)) {
      if (c.book.personId !== personId) continue;
      blow = c.book.type === "damage" && !c.book.bled && c.book.taken > 0 && c.stood?.before.state === "up" ? { by: c.by, ...(c.how ? { how: c.how } : {}), ...(c.roll ? { roll: c.roll } : {}), event: c.book, stood: c.stood, late: false, ...(fighting && ((d.attack && d.again && !d.attack.chance) || d.waits) ? { held: true as const } : {}), ...(d.again?.used ? { used: d.again.used } : {}) } : null;
    }
    const f = d.fight;
    if (blow && (f?.type === "turn" || (f?.type === "leave" && f.next !== ""))) {
      if (blow.late) blow = null;
      else if (f.turn === personId) blow = { ...blow, late: true };
    }
    if (f?.type === "end") blow = null;
  }
  return blow;
}
