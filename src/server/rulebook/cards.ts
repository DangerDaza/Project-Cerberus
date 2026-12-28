// The cards a line of the rule book ended (docs/rulebook.md R124).
//
// A spell or a feature that ends a condition takes a card that says the same
// off whoever it is used on. A card is kept with the world's cards and not in
// the story, so the line names the cards it ended (`cards` on the line): taken
// back, they stand again; put back, they are ended again. Nothing else is kept
// for it.

import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type MessageRow, type WorldDb } from "../db/worlddb.ts";
import { endCondition, unendCondition } from "../rules/conditions.ts";

/** What a line that ended a card says ended it: the spell or the feature by its name. */
export const endedBy = (roll: Pick<DiceRoll, "cast" | "use">): string => `${roll.cast?.spell ?? roll.use?.name ?? "The rule book"}.`;

/** The cards a line names as ended by it. None for any other line. */
export function cardsOf(line: Pick<MessageRow, "kind" | "data">): { roll: DiceRoll; cards: number[] } | null {
  if (line.kind !== "dice") return null;
  const roll = parseJson<DiceRoll>(line.data);
  const cards = roll && Array.isArray(roll.cards) ? roll.cards.filter((id) => Number.isInteger(id)) : [];
  return roll && cards.length > 0 ? { roll, cards } : null;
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
}

/** The line is taken back, or is about to be made again: the cards it ended stand again, as if it had never ended them. */
export function cardsBack(world: WorldDb, line: Pick<MessageRow, "id" | "kind" | "data">): void {
  const named = cardsOf(line);
  if (!named) return;
  for (const id of named.cards) unendCondition(world.rules.open, id, line.id);
}
