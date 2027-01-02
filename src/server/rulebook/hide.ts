// The Hide action for everyone, in a fight of a world played the Full way (src/shared/rulebook-hide.ts,
// docs/rulebook.md R143).
//
// It is one dice line made of the same parts as a Rogue's Cunning Action (uses.ts): whose check it was, and the
// action it cost. It is asked for as one more thing done with the hands, so the line is made again, mended and taken
// back as those are.

import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { classStateOf, levelIn, useSaveLine, type UseRoll } from "../../shared/rulebook-classes.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { canAct } from "../../shared/rulebook-full.ts";
import { HIDE, HIDE_DC, HIDE_ID, hideAlready, hideCame, hideCost, hideNowhere, hideTries } from "../../shared/rulebook-hide.ts";
import { ABILITY_NAME, bookCondition } from "../../shared/rulebook-play.ts";
import { quickOf } from "../../shared/rulebook-quick.ts";
import { obscuring } from "../../shared/rulebook-sight.ts";
import { shownBy, shownWhy } from "../../shared/rulebook-lamps.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { coveredNow } from "./board.ts";
import { beginRoll, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { bookEvents, requireFull, sceneIds, standingView, standingNow } from "./full.ts";
import { roll } from "./grapple.ts";
import { countedConditions } from "./light.ts";
import { inGloom, standsInDark } from "./lit.ts";
import { sheetIn } from "./shape.ts";
import { unseenNow } from "./sight.ts";
import { charge, lastingNow, stanceNow, turnLeftNow } from "./stance.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Whether somebody stands where they can hide: "while you're Heavily Obscured or behind Three-Quarters Cover or Total
 * Cover, and you must be out of any enemy's line of sight" (rules-glossary/rules-definitions/hide-action).
 * - Cover: on a map the ground says it, from every enemy who can act (board.ts); off one, where the narrator put them.
 * - Heavily Obscured: they stand in a spell's area that is (src/shared/rulebook-sight.ts) or in the dark
 *   (src/shared/rulebook-lit.ts), and no enemy who can act sees them there, by a sense of its own or by standing in it
 *   beside them.
 */
export function hideSpot(world: WorldDb, storyId: number, personId: number): boolean {
  if (coveredNow(world, storyId, personId) ?? stanceNow(world, storyId).places.get(personId)?.cover === "three-quarters") return true;
  const fight = fightNow(world, storyId);
  const on = lastingNow(world, storyId);
  if (!fight || (obscuring(on, personId).length === 0 && !standsInDark(world, storyId, personId))) return false;
  const side = fight.fighters.find((f) => f.personId === personId)?.side;
  const standing = standingView(world, storyId);
  const foes = fight.fighters.filter((f) => f.side !== side && standing.some((s) => s.personId === f.personId && canAct(s.standing)));
  return foes.every((f) => unseenNow(world, storyId, f.personId, personId, { lasting: on }) !== undefined);
}

/** Why somebody cannot hide where they are now: they are hidden already, or there is nowhere to. Empty when they can. */
export function cannotHide(world: WorldDb, storyId: number, person: { id: number; name: string }): string {
  if (stanceNow(world, storyId).hidden.has(person.id)) return hideAlready(person.name);
  const shown = shownBy(lastingNow(world, storyId), person.id);
  if (shown) return shownWhy(person.name, shown);
  return hideSpot(world, storyId, person.id) ? "" : hideNowhere(person.name);
}

/** Whether hiding takes only the Bonus Action of whoever does it with the button. A Rogue's Cunning Action is a feature of its own. */
function hidesQuick(world: WorldDb, storyId: number, personId: number): boolean {
  const sheet = sheetIn(world, storyId, personId);
  return hasFeature(sheet.features, "quick-hide") || (levelIn(classStateOf(sheet), "rogue") < 2 && quickOf(sheet, inGloom(world, storyId, personId)).hides);
}

/** Whose turn it is, when they could take the Hide action from where they are and are not hidden already, and whether it is their Bonus Action. For the fight's screen. */
export function hideView(world: WorldDb, storyId: number): { personId: number; quick?: true } | undefined {
  const fight = fightNow(world, storyId);
  if (!fight || stanceNow(world, storyId).hidden.has(fight.turn) || shownBy(lastingNow(world, storyId), fight.turn) || !hideSpot(world, storyId, fight.turn)) return undefined;
  return { personId: fight.turn, ...(hidesQuick(world, storyId, fight.turn) ? { quick: true as const } : {}) };
}

/**
 * Somebody takes the Hide action: "you must succeed on a DC 15 Dexterity (Stealth) check".
 * `{ personId, does: "hide" }`: who hides.
 */
export function hideOut(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  if (!scene || !person) throw new UserError("Say who hides.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  // Without turns there is nobody's attack for it to count against: outside a fight a check is rolled as any other.
  if (!(fightNow(world, storyId)?.fighters ?? []).some((f) => f.personId === person.id)) throw new UserError(`${person.name} is not in a fight. Outside one, tell it in the story, and a check settles it.`, 409);

  const state = standingNow(world, storyId, person.id).state;
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);
  // A companion does only what it is told in its holder's turn, and what it can be told is under "Features".
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  if (holder) throw new UserError(`${person.name} does only what ${holder.name} can tell it to, and this is none of it.`, 409);
  const why = cannotHide(world, storyId, person);
  if (why) throw new UserError(why, 409);

  beginRoll("grab", raw);
  const quick = hidesQuick(world, storyId, person.id);
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    const cost = hideCost(left, quick);
    // What ends a prowl says so, and nobody tries it twice.
    if (cost === "") return mine ? { costs: [], gives: {} } : { problem: missing(left, mine, ["action"]) };
    const problem = missing(left, mine, [cost]);
    return problem ? { problem } : { costs: [cost] };
  });
  const check = roll(world, storyId, person, "check", HIDE_DC, "", person.id, [{ ability: "dex", skill: "stealth" }]);
  const use: UseRoll = { personId: person.id, who: person.name, action: HIDE_ID, name: HIDE, what: HIDE, spent: [], notes: [], saves: [check] };
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, ...paid };
  writeRoll(world, { storyId, sceneId: scene.id, text: `${hideTries(person.name)} ${useSaveLine(check, ABILITY_NAME[check.ability])} ${hideCame(person.name, check.success)}`, data });
  return data;
}
