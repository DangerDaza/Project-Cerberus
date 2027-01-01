// The cards a line of the rule book ended or changed (docs/rulebook.md R124, R125).
//
// A spell or a feature that ends a condition takes a card that says the same
// off whoever it is used on. A card is kept with the world's cards and not in
// the story, so the line names the cards it ended (`cards` on the line): taken
// back, they stand again; put back, they are ended again. A rest that takes a
// level of Exhaustion off a card gives the card its new name the same way
// (`named` on the line). Nothing else is kept for it.

import type { BookEvent, Stood } from "../../shared/rulebook-full.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type MessageRow, type WorldDb } from "../db/worlddb.ts";
import { endCondition, renameCondition, unendCondition, unnameCondition } from "../rules/conditions.ts";
import { standingIn } from "./full.ts";
import { allConditions } from "./light.ts";

/** What a line that ended or changed a card says did it: the spell or the feature by its name, or the rest. */
export const endedBy = (roll: Pick<DiceRoll, "cast" | "use" | "rest">): string =>
  `${roll.cast?.spell ?? roll.use?.name ?? (roll.rest ? (roll.rest.kind === "long" ? "A Long Rest" : "A Short Rest") : "The rule book")}.`;

/** The cards a line names as ended by it, and those it gave another name. Null for a line that names none. */
export function cardsOf(line: Pick<MessageRow, "kind" | "data">): { roll: DiceRoll; cards: number[]; named: { id: number; name: string }[] } | null {
  if (line.kind !== "dice") return null;
  const roll = parseJson<DiceRoll>(line.data);
  const cards = roll && Array.isArray(roll.cards) ? roll.cards.filter((id) => Number.isInteger(id)) : [];
  const named = roll && Array.isArray(roll.named) ? roll.named.filter((n) => n && Number.isInteger(n.id) && typeof n.name === "string" && n.name.trim() !== "") : [];
  return roll && cards.length + named.length > 0 ? { roll, cards, named } : null;
}

/**
 * The Hurt tags a line about to be written ends, because it brought whoever has one back to all their Hit Points
 * (docs/rulebook.md R224). Only one the note-taker read from the story: what the player gave by hand is theirs to end.
 */
export function healedCards(world: WorldDb, storyId: number, data: DiceRoll): { id: number; who: string }[] {
  const whole = new Map<number, boolean>();
  const read = (r: { book?: BookEvent; stood?: Stood }): void => {
    if (!r.book || !r.stood) return;
    const { after, max } = r.stood;
    // The last thing a line does to somebody is how it leaves them.
    whole.set(r.book.personId, (r.book.type === "heal" || r.book.type === "set") && after.state === "up" && after.hp >= max);
  };
  read(data);
  for (const r of data.cast?.results ?? []) read(r);
  for (const r of data.use?.results ?? []) read(r);
  for (const r of data.rest?.results ?? []) {
    read(r);
    // A Long Rest finished with no Hit Points to give back heals the wound as well.
    if (data.rest!.kind !== "long" || data.rest!.broken || r.book) continue;
    const { standing, max } = standingIn(world, storyId, r.personId);
    whole.set(r.personId, max > 0 && standing.state === "up" && standing.hp >= max);
  }
  return [...whole].flatMap(([personId, is]) =>
    is
      ? allConditions(world, storyId, personId).flatMap((c) => (c.id !== undefined && c.origin === "notes" && c.name === "Hurt" ? [{ id: c.id, who: world.getPerson(personId)?.name ?? "Someone" }] : []))
      : [],
  );
}

/**
 * Ends the cards a line names, as that line's doing: when the line is written, and when it is put back after it was
 * taken back. A card that is gone by then, or was ended some other way, is left as it is. Through the open door, as the
 * line was written: a sealed card cannot be found there.
 */
export function endCards(world: WorldDb, line: MessageRow): void {
  const named = cardsOf(line);
  if (!named) return;
  const until = world.getScene(line.scene_id)?.storyTime ?? "";
  for (const id of named.cards) endCondition(world.rules.open, id, { reason: endedBy(named.roll), quote: "", until, origin: "player", messageId: line.id });
  for (const n of named.named) renameCondition(world.rules.open, n.id, { name: n.name, reason: endedBy(named.roll), until, messageId: line.id });
}

/** The line is taken back, or is about to be made again: the cards it ended stand again, as if it had never ended them. */
export function cardsBack(world: WorldDb, line: Pick<MessageRow, "id" | "kind" | "data">): void {
  const named = cardsOf(line);
  if (!named) return;
  for (const id of named.cards) unendCondition(world.rules.open, id, line.id);
  for (const n of named.named) unnameCondition(world.rules.open, n.id, line.id);
}
