// Who can mend a roll of theirs that failed, now: a Bardic Inspiration die
// they hold, and what their class gives for it (src/shared/rulebook-mend.ts).
// Read back from the story's lines, like everything else of the rule book.

import { classKeyOf, leftOf, levelIn, statesOf } from "../../shared/rulebook-classes.ts";
import { counterCharm, diceHeld, mendersOf, type DieHeld, type Mender } from "../../shared/rulebook-mend.ts";
import { metaOptions } from "../../shared/rulebook-metamagic.ts";
import { hoursBetween } from "../../shared/time.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { applyFight, type FightState } from "../../shared/rulebook-fight.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { retortsOf } from "../../shared/rulebook-retorts.ts";
import { ownMenders } from "../../shared/rulebook-subplay.ts";
import { bookEvents, sceneIds, standingNow } from "./full.ts";
import { countedConditions } from "./light.ts";
import { feetNow } from "./react.ts";
import { defianceNow } from "./legends.ts";
import { retortNow } from "./retorts.ts";
import { sheetIn } from "./shape.ts";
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
 * be somebody else's, with a Reaction of theirs, and so can a Bard's Countercharm: in a fight only for those on their
 * own side, and only while they can take one.
 *
 * `passed`: the turn passed right after the roll, by the app's own hand, so whether a Reaction is left is asked as of
 * before that: "When you take a Reaction, you can't take another one until the start of your next turn", and the turn
 * that began since is no reason to have one again for a roll made before it.
 *
 * `spoils`: what the other side of the fight has against a roll of theirs that succeeded, and nothing else.
 *
 * Whoever the failed roll itself left unable to act cannot answer it: "a Reaction takes place immediately after its
 * trigger" (playing-the-game/actions/reactions), and by then they have what the failure gave. So a Bard held by a
 * Hypnotic Pattern has no Countercharm for their own saving throw against it.
 */
export function mendersNow(world: WorldDb, storyId: number, personId: number, at: { passed?: boolean; spoils?: boolean } = {}): Mender[] {
  const state = foughtNow(world, storyId);
  if (at.spoils && !state) return [];
  const uses = usesNow(world, storyId, personId);
  const die = heldNow(world, storyId).find((h) => h.personId === personId);
  const out = at.spoils ? [] : mendersOf(uses ? statesOf(uses.cls).map((s) => ({ key: classKeyOf(s.cls), level: s.level, sub: s.sub, meta: metaOptions(s).map((m) => m.id) })) : [], uses ? leftOf(uses.resources, uses.state) : {}, die);
  const side = state?.fighters.find((f) => f.personId === personId)?.side;
  for (const by of sceneIds(world, storyId)) {
    const foe = state !== null && state.fighters.find((f) => f.personId === by)?.side !== side;
    if (foe !== (at.spoils === true)) continue;
    const theirs = by === personId ? uses : usesNow(world, storyId, by);
    const ways = theirs ? ownMenders(theirs.cls, { left: leftOf(theirs.resources, theirs.state), on: theirs.state.on }, by === personId).filter((w) => (w.spoils === true) === (at.spoils === true)) : [];
    const counter = theirs && !at.spoils ? counterCharm({ key: "bard", level: levelIn(theirs.cls, "bard") }) : null;
    const helps = at.spoils ? [] : helpOf(world, storyId, by);
    const stands = by === personId && !at.spoils ? defiance(world, storyId, by) : [];
    if (stands.length > 0) out.push(...stands);
    if (ways.length === 0 && helps.length === 0 && !counter) continue;
    const stuck = countedConditions(world, storyId, by).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
    const able = standingNow(world, storyId, by).state === "up" && !stuck && (turnLeftNow(world, storyId, by, at.passed ? 1 : 0)?.left.reaction ?? true);
    const from = world.getPerson(by)?.name ?? "";
    // On a fight's map somebody else's is only for whoever is near enough to them.
    const feet = by === personId ? undefined : feetNow(world, storyId, by, personId);
    for (const w of [...ways, ...helps, ...(counter ? [counter] : [])]) if ((!w.reaction || able) && (feet === undefined || w.feet === undefined || feet <= w.feet)) out.push(by === personId ? w : { ...w, by, from });
  }
  return out;
}

/** A dragon's Legendary Resistance and the like, while they have one left today (docs/rulebook.md R251). */
function defiance(world: WorldDb, storyId: number, personId: number): Mender[] {
  const name = defianceNow(world, storyId, personId);
  return name ? [{ id: "legendary-resistance", name, kinds: ["save"], makes: true, act: name }] : [];
}

/** What of a stat block's helps a check or a saving throw along: a Sphinx of Wonder's Burst of Ingenuity, while it has one left. */
function helpOf(world: WorldDb, storyId: number, by: number): Mender[] {
  const has = retortsOf(sheetIn(world, storyId, by)).filter((x) => x.does.is === "helps");
  return has.flatMap(({ name }): Mender[] => {
    const does = retortNow(world, storyId, { id: by, name: "" }, name)?.does;
    return does?.is === "helps" ? [{ id: "burst-of-ingenuity", name, kinds: ["check", "save"], plus: does.plus, reaction: true, feet: does.feet, act: name }] : [];
  });
}

/** The fight that is on, read from its lines. */
function foughtNow(world: WorldDb, storyId: number): FightState | null {
  let state: FightState | null = null;
  for (const l of linesNow(world, storyId)) if (l.fight) state = applyFight(state, l.fight);
  return state;
}
