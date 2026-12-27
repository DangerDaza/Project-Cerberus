// Who can mend a roll of theirs that failed, now: a Bardic Inspiration die
// they hold, and what their class gives for it (src/shared/rulebook-mend.ts).
// Read back from the story's lines, like everything else of the rule book.

import { classKeyOf, leftOf } from "../../shared/rulebook-classes.ts";
import { diceHeld, mendersOf, type DieHeld, type Mender } from "../../shared/rulebook-mend.ts";
import { metaOptions } from "../../shared/rulebook-metamagic.ts";
import { hoursBetween } from "../../shared/time.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { applyFight, type FightState } from "../../shared/rulebook-fight.ts";
import { standingOf, vitalsOf } from "../../shared/rulebook-full.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { ownMenders } from "../../shared/rulebook-subplay.ts";
import { bookEvents, sceneIds } from "./full.ts";
import { countedConditions, sheetOf } from "./light.ts";
import { linesNow, turnLeftNow } from "./stance.ts";
import { usesNow } from "./used.ts";

/** The Bardic Inspiration dice held in a story now. */
export function heldNow(world: WorldDb, storyId: number): DieHeld[] {
  const clock = world.currentScene(storyId)?.storyTime ?? "";
  const lines = world.listMessages(storyId).map((m) => (m.kind === "scene" ? ("scene" as const) : m.kind === "dice" && m.data ? (JSON.parse(m.data) as DiceRoll) : null));
  return diceHeld(lines, (since) => hoursBetween(since, clock));
}

/**
 * The ways someone has now to mend a roll of theirs. Usually none. What a subclass of the world's own gives for it can
 * be somebody else's, with a Reaction of theirs: in a fight only for those on their own side, and only while they can
 * take one.
 */
export function mendersNow(world: WorldDb, storyId: number, personId: number): Mender[] {
  const uses = usesNow(world, storyId, personId);
  const die = heldNow(world, storyId).find((h) => h.personId === personId);
  const out = mendersOf(uses ? { key: classKeyOf(uses.cls.cls), level: uses.cls.level, sub: uses.cls.sub, meta: metaOptions(uses.cls).map((m) => m.id) } : null, uses ? leftOf(uses.resources, uses.state) : {}, die);
  const state = foughtNow(world, storyId);
  const side = state?.fighters.find((f) => f.personId === personId)?.side;
  for (const by of sceneIds(world, storyId)) {
    if (state && state.fighters.find((f) => f.personId === by)?.side !== side) continue;
    const theirs = by === personId ? uses : usesNow(world, storyId, by);
    const ways = theirs ? ownMenders(theirs.cls, { left: leftOf(theirs.resources, theirs.state), on: theirs.state.on }, by === personId) : [];
    if (ways.length === 0) continue;
    const { hpMax } = vitalsOf(sheetOf(world, by));
    const stuck = countedConditions(world, storyId, by).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
    const able = standingOf(bookEvents(world, storyId), by, hpMax).state === "up" && !stuck && (turnLeftNow(world, storyId, by)?.left.reaction ?? true);
    for (const w of ways) if (!w.reaction || able) out.push(by === personId ? w : { ...w, by, from: world.getPerson(by)?.name ?? "" });
  }
  return out;
}

/** The fight that is on, read from its lines. */
function foughtNow(world: WorldDb, storyId: number): FightState | null {
  let state: FightState | null = null;
  for (const l of linesNow(world, storyId)) if (l.fight) state = applyFight(state, l.fight);
  return state;
}
