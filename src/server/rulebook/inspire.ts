// Spending Heroic Inspiration: the last line of dice is taken back and made
// again with one die thrown anew (src/shared/rulebook-inspire.ts). One line in
// place of another, so Undo and what the narrator reads know nothing of it.

import { worthAgain, type InspireView, type Tape } from "../../shared/rulebook-inspire.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { parseJson, type MessageRow, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { attackWith } from "./attack.ts";
import { cardsBack } from "./cards.ts";
import { castSpell } from "./cast.ts";
import { grab } from "./grapple.ts";
import { bookDice } from "./light.ts";
import { inspired, withDice } from "./dice.ts";
import { fightDo } from "./fight.ts";
import { changeHitPoints } from "./full.ts";
import { checkAgain } from "./lasting.ts";
import { takeRest } from "./rest.ts";
import { isRetort } from "./retorts.ts";
import { playViewAnswer } from "./answer.ts";
import { useFeature } from "./uses.ts";

export interface Last {
  line: MessageRow;
  roll: DiceRoll & { tape: Tape };
  /** The turn passed right after it, by the app's own hand: it goes with the line, and passes again. */
  passed: MessageRow | null;
}

/** The line whose dice were thrown just now, or null: "immediately after rolling it" is before anything else happens. */
export function lastRoll(world: WorldDb, storyId: number): Last | null {
  const pending = world.pendingEvents(storyId);
  const newest = world.listMessages(storyId).at(-1);
  const read = (m: MessageRow | undefined): DiceRoll | null => (m?.kind === "dice" ? parseJson<DiceRoll>(m.data) : null);
  const end = pending.at(-1);
  if (!end || end.id !== newest?.id) return null;
  const roll = read(end);
  if (roll?.tape) return { line: end, roll: roll as Last["roll"], passed: null };
  // The app plays an enemy's turn and passes the turn in one go, so a blow of theirs is followed by a line of its own.
  const before = pending.at(-2);
  const blow = read(before);
  // Temporary Hit Points a held Heroism gave as the turn began are given again when the turn passes again.
  if (before && roll?.fight?.type === "turn" && (!roll.book || roll.book.type === "temp") && blow?.tape && !blow.fight) return { line: before, roll: blow as Last["roll"], passed: end };
  return null;
}

/** What makes a line again from what was asked for, by the part of the app that made it. */
export const REMAKE: Record<Tape["did"], (world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }, was?: DiceRoll) => unknown> = {
  // A saving throw of a turn's end is made again as that one, with what it lifts (lasting.ts).
  check: checkAgain,
  hp: changeHitPoints,
  attack: attackWith,
  grab,
  cast: castSpell,
  // What answered a blow (retorts.ts) answers it still.
  use: (world, storyId, request, opts) => useFeature(world, storyId, request, isRetort(world, storyId, request) ? { ...opts, answering: true } : opts),
  rest: takeRest,
  fight: fightDo,
};

/** Who could throw which die again now. Usually nobody. */
export function inspireView(world: WorldDb, storyId: number): InspireView[] {
  const last = lastRoll(world, storyId);
  if (!last) return [];
  const actor = last.roll.attack?.personId ?? last.roll.cast?.personId ?? last.roll.use?.personId;
  return [...new Set(last.roll.tape.dice.map((d) => d.who))]
    // Someone who ended their own turn has let the moment go.
    .filter((who) => !(last.passed && who === actor) && inspired(world, storyId, who))
    .map((personId) => ({ messageId: last.line.id, personId, name: world.getPerson(personId)?.name ?? "", dice: worthAgain(last.roll.tape.dice, personId) }))
    .filter((v) => v.dice.length > 0);
}

/** What the play screen needs: everything before it, and in a world played the Full way the dice that could be thrown again. */
export function playViewInspire(world: WorldDb, storyId: number): RulebookPlay | null {
  const view = playViewAnswer(world, storyId);
  if (!view || view.mode !== "full") return view;
  const inspire = inspireView(world, storyId);
  return inspire.length > 0 ? { ...view, inspire } : view;
}

/** Throws one die of the last line again. */
export function throwAgain(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): void {
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const last = lastRoll(world, storyId);
  const view = inspireView(world, storyId).find((v) => v.messageId === r.messageId && v.dice.some((d) => d.at === r.at));
  if (!last || !view) throw new UserError("Heroic Inspiration is for a die thrown just now, by someone who has it.", 409);
  const die = view.dice.find((d) => d.at === r.at)!;
  const { did, request, dice } = last.roll.tape;
  world.db.transaction(() => {
    if (last.passed) world.deleteMessage(last.passed.id);
    // A card the line ended stands again before the line is made again, which ends it anew (cards.ts).
    cardsBack(world, last.line);
    world.deleteMessage(last.line.id);
    const now = die.sides === 20 ? bookDice.d20() : bookDice.die(die.sides);
    const changed = dice.map((d, at) => (at === die.at ? { ...d, n: now } : d));
    withDice(changed, { personId: view.personId, who: view.name, was: die.n, sides: die.sides, now }, () => REMAKE[did](world, storyId, request, opts, last.roll));
    if (last.passed) fightDo(world, storyId, { do: "next" }, opts);
  });
}
