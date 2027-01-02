// What a line of a fight left on somebody, as a turn ends (src/shared/rulebook-lasting.ts).
//
// Before a turn passes, whoever's turn it was makes again each saving throw
// that something left on them asks for: "At the end of each of its turns, the
// Poisoned target repeats the save, ending the effect on itself on a success."
// Each is a saving throw like any other, in a line of its own, so the narrator
// is told and Undo takes it back. A success carries what it lifts.
//
// The line keeps which of them it was (`due` on its check). A roll that failed
// can be mended the moment it fails, and the line is then made again: it is
// made again as this very saving throw, with what it lifts, and when the turn
// passes again nothing is asked for a second time.

import { mindAgain } from "./mind.ts";
import { babbleAgain } from "./nearby.ts";
import { ledBy, type FightState } from "../../shared/rulebook-fight.ts";
import { GIVEN_CONDITIONS, savesDue, type SaveDue } from "../../shared/rulebook-lasting.ts";
import { isSung, luredBy, withstood } from "../../shared/rulebook-song.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { areaAgain, areaEnds } from "./area.ts";
import { startAgain } from "./breakfree.ts";
import { rollCheckNow, standingIn } from "./full.ts";
import { letsGo, spellHurts } from "./wounds.ts";
import { lastingNow, linesNow } from "./stance.ts";
import { flareAgain } from "./wards.ts";

/** The saving throws the end of the turn that is on asks of whoever has it, and of a companion who acts in it. Called before the turn passes. */
export function savesAtTurnEnd(world: WorldDb, storyId: number, state: FightState): void {
  for (const personId of [state.turn, ...ledBy(state, state.turn).map((f) => f.personId)]) savesOf(world, storyId, personId);
}

/**
 * The saving throws of a turn's end that were made already: the story's newest lines, for as long as each is one.
 * There are some only when the turn passes a second time, after one of them was mended or had a die thrown again.
 */
function madeAlready(world: WorldDb, storyId: number): { personId: number; by: number; source: string }[] {
  const made: { personId: number; by: number; source: string }[] = [];
  const lines = linesNow(world, storyId);
  for (let i = lines.length - 1; i >= 0; i--) {
    const c = lines[i]!.check;
    if (!c?.due) break;
    made.push({ personId: c.personId, ...c.due });
  }
  return made;
}

const thriceSays = (n: number, success: boolean): string => `${n} of the three that ${success ? "end it" : "bring the worst of it"}.`;

/** How many of these saving throws succeeded and failed since the spell was cast, by their lines. */
function tallyOf(world: WorldDb, storyId: number, personId: number, d: SaveDue): { saved: number; failed: number } {
  const count = { saved: 0, failed: 0 };
  for (const l of [...linesNow(world, storyId)].reverse()) {
    if (l.cast?.personId === d.by && l.cast.spell === d.source && l.cast.how !== "again") break;
    const c = l.check;
    if (c?.due && c.personId === personId && c.due.by === d.by && c.due.source === d.source) count[c.success ? "saved" : "failed"] += 1;
  }
  return count;
}

/** One of them, rolled: what a success lifts, and what a failure puts in its place. */
function rollDue(world: WorldDb, storyId: number, personId: number, d: SaveDue, opts: { writing: boolean }): DiceRoll {
  const count = d.thrice ? tallyOf(world, storyId, personId, d) : { saved: 0, failed: 0 };
  const won = count.saved >= 2;
  const lost = count.failed >= 2;
  const against = d.what.filter((w) => (GIVEN_CONDITIONS as readonly string[]).includes(w));
  // A success against a song keeps them from it for a day, whenever it is made (docs/rulebook.md R242).
  const on = lastingNow(world, storyId);
  const sung = isSung(on, { personId, by: d.by, source: d.source }) ? luredBy(on, personId) : undefined;
  return rollCheckNow(
    world,
    storyId,
    { personId, kind: "save", ability: d.ability, dc: d.dc, label: d.source, against },
    {
      writing: opts.writing,
      due: { by: d.by, source: d.source },
      // What it ends on a success: everything that one use left on them. Where a failure brings something worse
      // in its place (Sleep: "If the target fails the second save, the target has the Unconscious condition"),
      // what waited on the saving throw goes and that comes.
      lifts: (success) => (d.thrice && !(success ? won : lost) ? [] : success ? [{ personId, by: d.by, source: d.source }] : d.then.length > 0 ? d.what.map((what) => ({ personId, by: d.by, source: d.source, what })) : []),
      gives: (success) => (success && sung ? [withstood(sung, world.currentScene(storyId)?.storyTime)] : success || (d.thrice && !lost) ? [] : d.then),
      // Flesh to Stone: "keep track of both until the target collects three of a kind."
      ...(d.thrice ? { comes: (success: boolean) => [thriceSays(success ? count.saved + 1 : count.failed + 1, success)] } : {}),
      // Phantasmal Killer: "On a failed save, it takes the Psychic damage again. On a successful save, the spell ends."
      ...(d.wounds || d.over
        ? {
            dealer: d.by,
            hurts: (success: boolean) => (success ? (d.over && (!d.thrice || won) ? letsGo(world, storyId, d.by, d.source) : null) : d.wounds ? spellHurts(world, storyId, { personId, by: d.by, source: d.source }, d.wounds) : null),
          }
        : {}),
    },
  );
}

function savesOf(world: WorldDb, storyId: number, personId: number): void {
  if (standingIn(world, storyId, personId).standing.state === "dead") return;
  const due = savesDue(lastingNow(world, storyId), personId);
  const made = madeAlready(world, storyId);
  // And what a spell's area asks of whoever ends a turn in it (area.ts).
  areaEnds(world, storyId, personId, made);
  for (const d of due) {
    if (made.some((m) => m.personId === personId && m.by === d.by && m.source === d.source)) continue;
    try {
      rollDue(world, storyId, personId, d, { writing: false });
    } catch (err) {
      // Whoever is no longer in the scene rolls nothing, and the turn passes all the same.
      if (!(err instanceof UserError)) throw err;
    }
  }
}

/**
 * A check's line made again from what was asked for (inspire.ts, mend.ts). One that was a saving throw of a turn's end
 * is made again as that: the line it takes the place of is gone by now, so what it was for is due once more.
 */
export function checkAgain(world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }, was?: DiceRoll): DiceRoll {
  const c = was?.check;
  const d = c?.due ? savesDue(lastingNow(world, storyId), c.personId).find((x) => x.by === c.due!.by && x.source === c.due!.source) : undefined;
  if (c && d) return rollDue(world, storyId, c.personId, d, opts);
  // One a turn began or ended with in a spell's area is made again as that, with what a failure leaves (area.ts).
  // And one that followed the damage of a turn's beginning, with what a success ends (breakfree.ts).
  return flareAgain(world, storyId, request, opts) ?? mindAgain(world, storyId, request, opts) ?? babbleAgain(world, storyId, request, opts) ?? areaAgain(world, storyId, request, opts) ?? startAgain(world, storyId, request, opts) ?? rollCheckNow(world, storyId, request, opts);
}
