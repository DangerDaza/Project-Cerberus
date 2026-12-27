// What a line of a fight left on somebody, as a turn ends (src/shared/rulebook-lasting.ts).
//
// Before a turn passes, whoever's turn it was makes again each saving throw
// that something left on them asks for: "At the end of each of its turns, the
// Poisoned target repeats the save, ending the effect on itself on a success."
// Each is a saving throw like any other, in a line of its own, so the narrator
// is told and Undo takes it back. A success carries what it lifts.

import { ledBy, type FightState } from "../../shared/rulebook-fight.ts";
import { GIVEN_CONDITIONS, savesDue } from "../../shared/rulebook-lasting.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { rollCheckNow, standingIn } from "./full.ts";
import { lastingNow } from "./stance.ts";

/** The saving throws the end of the turn that is on asks of whoever has it, and of a companion who acts in it. Called before the turn passes. */
export function savesAtTurnEnd(world: WorldDb, storyId: number, state: FightState): void {
  for (const personId of [state.turn, ...ledBy(state, state.turn).map((f) => f.personId)]) savesOf(world, storyId, personId);
}

function savesOf(world: WorldDb, storyId: number, personId: number): void {
  const due = savesDue(lastingNow(world, storyId), personId);
  if (due.length === 0 || standingIn(world, storyId, personId).standing.state === "dead") return;
  for (const d of due) {
    const against = d.what.filter((w) => (GIVEN_CONDITIONS as readonly string[]).includes(w));
    try {
      rollCheckNow(
        world,
        storyId,
        { personId, kind: "save", ability: d.ability, dc: d.dc, label: d.source, against },
        {
          writing: false,
          // What it ends on a success: everything that one use left on them. Where a failure brings something worse
          // in its place (Sleep: "If the target fails the second save, the target has the Unconscious condition"),
          // what waited on the saving throw goes and that comes.
          lifts: (success) => (success ? [{ personId, by: d.by, source: d.source }] : d.then.length > 0 ? d.what.map((what) => ({ personId, by: d.by, source: d.source, what })) : []),
          gives: (success) => (success ? [] : d.then),
        },
      );
    } catch (err) {
      // Whoever is no longer in the scene rolls nothing, and the turn passes all the same.
      if (!(err instanceof UserError)) throw err;
    }
  }
}
