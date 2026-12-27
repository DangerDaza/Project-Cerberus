// The last blow someone took, for whatever answers one at once: a Stone or a
// Storm Goliath's Reaction (character-origins/character-species/species-descriptions/goliath).
//
// "When you take damage, you can take a Reaction": so it has to be the last
// thing that happened to them, and the story must not have moved on since. In a
// fight a blow can still be answered through the turn of theirs that follows
// it, because the app passes the turn before a player has had the chance.

import { GIANT } from "../../shared/rulebook-classes.ts";
import type { BookEvent, Stood } from "../../shared/rulebook-full.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type WorldDb } from "../db/worlddb.ts";

export interface Blow {
  /** Who dealt it, or null when nothing says: damage typed in by hand. */
  by: number | null;
  /** Hand to hand or from a distance, when it was an attack roll. */
  how?: "melee" | "ranged";
  event: Extract<BookEvent, { type: "damage" }>;
  stood: Stood;
  /** Their own turn has begun since. */
  late: boolean;
}

/** Every change to anyone's Hit Points a line holds, in order, with who caused it. */
function changesOf(d: DiceRoll): { by: number | null; how?: "melee" | "ranged"; book: BookEvent; stood?: Stood }[] {
  const out: ReturnType<typeof changesOf> = [];
  for (const r of d.cast?.results ?? []) if (r.book) out.push({ by: d.cast!.personId, ...(r.attack ? { how: r.attack.how } : {}), book: r.book, ...(r.stood ? { stood: r.stood } : {}) });
  for (const r of d.rest?.results ?? []) if (r.book) out.push({ by: null, book: r.book });
  for (const r of d.use?.results ?? []) out.push({ by: d.use!.personId, book: r.book, stood: r.stood });
  // The Death Saving Throw that comes with a turn is no answer to the blow, and the app rolls it before anyone could give one.
  if (d.book && !(d.fight && d.book.type === "death-save")) out.push({ by: d.attack?.personId ?? d.cast?.personId ?? null, ...(d.attack ? { how: d.attack.how } : {}), book: d.book, ...(d.stood ? { stood: d.stood } : {}) });
  return out;
}

/** The blow someone can still answer now, or null. */
export function blowOn(world: WorldDb, storyId: number, personId: number): Blow | null {
  let blow: Blow | null = null;
  for (const m of world.listMessages(storyId)) {
    const d = m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null;
    if (!d) {
      blow = null;
      continue;
    }
    // One Reaction for one blow, whether it was enough or not.
    if (d.use?.personId === personId && d.use.spent.some((s) => s.id === GIANT && s.by > 0)) blow = null;
    if (d.use?.answered && (d.use.answeredFor ?? d.use.personId) === personId) blow = null;
    for (const c of changesOf(d)) {
      if (c.book.personId !== personId) continue;
      blow = c.book.type === "damage" && c.book.taken > 0 && c.stood?.before.state === "up" ? { by: c.by, ...(c.how ? { how: c.how } : {}), event: c.book, stood: c.stood, late: false } : null;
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
