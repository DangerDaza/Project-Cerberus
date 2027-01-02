// The spells that rule a mind, as turns come and go in a fight of a world played the Full way (docs/rulebook.md R162 to
// R166). What each leaves on somebody is in src/shared/rulebook-mind.ts; here the app does with it what the book says
// happens "at the start of each of its turns", "on its next turn" and "whenever the target takes damage".
//
// Nothing new is kept: every step is a line of the fight's own, with what it gives and lifts, so Undo takes it back.
// What has a turn held to one thing is held as Command holds it (src/server/rulebook/command.ts).

import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { mustReach } from "./wards.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { SUGGESTS, COMPULSION, EYE_FEET, EYEBITE, cowedWhy, driveSays, driveWord, hidSays, muddle, muddleSays, orderSays, ruleOrder, shakeSays, sleepOf } from "../../shared/rulebook-mind.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { balksSays, followsSays, isSung, luredBy, withstood } from "../../shared/rulebook-song.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { mapAim } from "./attack.ts";
import { boardNow } from "./board.ts";
import { follow, perilsTo } from "./command.ts";
import { apart, beginRoll, dieOf, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { requireFull, rollCheckNow, sceneIds, standingIn } from "./full.ts";
import { countedConditions } from "./light.ts";
import { unseenNow } from "./sight.ts";
import { charge, lastingNow, linesNow, pay, turnLeftNow } from "./stance.ts";
import { coverOf, feetApart } from "../../shared/rulebook-map.ts";
import { letsGo } from "./wounds.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);
const upNow = (world: WorldDb, storyId: number, id: number): boolean => standingIn(world, storyId, id).standing.state === "up";

/** A line of the app's own, as a turn begins or after what brought it. */
function tells(world: WorldDb, storyId: number, says: string, more: Pick<DiceRoll, "gives" | "lifts"> = {}): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  const tell: FightTell = { who: "", you: "", says };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, ...more } satisfies DiceRoll });
}

/**
 * One saving throw of `tries`: what it was for stays with what was asked, so it is made again as what it was
 * (`mindAgain`). `edge`: no damage brought it, but what lies on the way a song leads them.
 */
function tryNow(world: WorldDb, storyId: number, g: Given, opts: { writing: boolean; edge?: true }): DiceRoll {
  const tries = g.tries!;
  const sung = isSung(lastingNow(world, storyId), g);
  const since = world.currentScene(storyId)?.storyTime;
  const cowed: Given = { what: "cowed", personId: g.personId, who: g.who, by: g.by, source: g.source, until: "their-start", cast: true };
  return rollCheckNow(
    world,
    storyId,
    { personId: g.personId, kind: "save", ability: tries.ability, dc: tries.dc, label: g.source, against: g.what === "charmed" || g.what === "frightened" ? [g.what] : [], mind: { by: g.by, source: g.source, ...(opts.edge ? { edge: true } : {}) } },
    {
      writing: opts.writing,
      began: true,
      spell: true,
      ...(tries.when === "hurt" && !opts.edge ? { due: { by: g.by, source: g.source } } : {}),
      lifts: (success) => (success && tries.when !== "start" ? [{ personId: g.personId, by: g.by, source: g.source }] : []),
      ...(tries.when === "start"
        ? { gives: (success: boolean) => (success ? [] : [cowed]), comes: (success: boolean) => [success ? `${g.who} keeps their turn.` : cowedWhy(g.source)] }
        : { comes: (success: boolean) => [success ? `${g.source} has ${g.who} no longer.` : `${g.source} holds on to ${g.who}.`], ...(sung ? { gives: (success: boolean) => (success ? [withstood(g, since)] : []) } : {}) }),
      // A Dominate is on one creature, so the spell ends with it. A Compulsion goes on for the others, and so does a song.
      ...(tries.when === "hurt" && !sung ? { dealer: g.by, hurts: (success: boolean) => (success ? letsGo(world, storyId, g.by, g.source) : null) } : {}),
    },
  );
}

/** Whoever is no longer in the scene rolls nothing, and the fight goes on. */
function quietly(doing: () => unknown): boolean {
  try {
    doing();
    return true;
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    return false;
  }
}

/** That saving throw, made again from what was asked for. Null when the request was no such roll, or nothing of the kind is on them any longer. */
export function mindAgain(world: WorldDb, storyId: number, request: unknown, opts: { writing: boolean }): DiceRoll | null {
  const r = (request && typeof request === "object" ? request : {}) as { personId?: unknown; mind?: { by?: unknown; source?: unknown; edge?: unknown } };
  if (!r.mind || typeof r.mind !== "object") return null;
  const g = lastingNow(world, storyId).find((x) => x.tries !== undefined && x.personId === whole(r.personId) && x.by === r.mind!.by && x.source === r.mind!.source);
  return g ? tryNow(world, storyId, g, { ...opts, ...(r.mind.edge === true ? { edge: true as const } : {}) }) : null;
}

/** "Whenever the target takes damage, it repeats the save, ending the spell on itself on a success." Once for each time. */
export function settleMinds(world: WorldDb, storyId: number): void {
  if (!fightNow(world, storyId)) return;
  for (const { personId, by, source } of lastingNow(world, storyId).filter((g) => (g.shaken ?? 0) > 0)) {
    for (let n = 0; n < 8; n++) {
      const g = lastingNow(world, storyId).find((x) => x.personId === personId && x.by === by && x.source === source && x.tries?.when === "hurt" && (x.shaken ?? 0) > 0);
      if (!g || standingIn(world, storyId, personId).standing.state === "dead") break;
      if (!apart(() => quietly(() => tryNow(world, storyId, g, { writing: false })))) break;
    }
  }
}

/** Somebody's turn has just begun: what rules them has it held to one thing, or does what it does at that moment. */
export function mindBegins(world: WorldDb, storyId: number, personId: number): void {
  if (!upNow(world, storyId, personId)) return;
  const mine = (what: Given["what"]): Given | undefined => lastingNow(world, storyId).find((g) => g.what === what && g.personId === personId);
  const held = (g: Given, word: string, says: string, more: Partial<Given> = {}): void => {
    // One word at a time: a Command they follow this turn, or an earlier one of these, comes first.
    if (lastingNow(world, storyId).some((x) => x.what === "commanded" && x.personId === personId && x.until === "turn")) return;
    tells(world, storyId, says, { gives: [{ what: "commanded", personId, who: g.who, by: g.by, source: g.source, until: "turn", cast: true, word, ...more }] });
  };

  // Compulsion: "must use as much of its movement as possible to move in that direction on its next turn".
  const driven = mine("driven");
  if (driven) {
    tells(world, storyId, `${driven.source} has ${driven.who} move.`, { lifts: [{ personId, what: "driven", by: driven.by, source: driven.source }] });
    const fight = fightNow(world, storyId)!;
    const me = fight.fighters.find((f) => f.personId === personId)!;
    const went = follow(world, storyId, fight, me, { ...driven, word: driven.word === "toward" ? "Approach" : "Flee" }, { feetOnly: true });
    went.walk?.();
    const still = lastingNow(world, storyId).find((g) => g.personId === personId && g.by === driven.by && g.source === driven.source && g.tries?.when === "move");
    if (still && upNow(world, storyId, personId)) quietly(() => tryNow(world, storyId, still, { writing: false }));
    if (!upNow(world, storyId, personId)) return;
  }

  // Bestow Curse: "must succeed on a Wisdom saving throw at the start of each of its turns or be forced to take the Dodge action".
  const dithers = mine("dithers");
  if (dithers?.tries) quietly(() => tryNow(world, storyId, dithers, { writing: false }));

  const swayed = mine("swayed");
  if (swayed) held(swayed, swayed.word === SUGGESTS[1] ? "Halt" : "Flee", `${swayed.who} follows the suggestion${swayed.word === SUGGESTS[1] ? " to stand aside" : " to leave"}.`);
  const ruled = mine("ruled");
  if (ruled && ruled.word !== "fight" && ruled.word !== undefined) held(ruled, ruled.word === "stay" ? "Halt" : "Flee", `${ruled.who} does as they were told.`);
  // A Harpy's song: "the target moves on its turn toward the harpy by the most direct route", and "before moving into
  // damaging terrain", it "repeats the save" (docs/rulebook.md R242).
  const lured = luredBy(lastingNow(world, storyId), personId);
  if (lured) {
    const perils = perilsTo(world, storyId, personId, lured.by);
    const charm = lastingNow(world, storyId).find((g) => g.what === "charmed" && g.tries !== undefined && g.personId === personId && g.by === lured.by && g.source === lured.source);
    if (perils.length > 0 && charm) {
      tells(world, storyId, balksSays(lured.who, perils));
      quietly(() => tryNow(world, storyId, charm, { writing: false, edge: true }));
    }
    if (luredBy(lastingNow(world, storyId), personId)) held(lured, "Approach", followsSays(lured.who, fightNow(world, storyId)?.fighters.find((f) => f.personId === lured.by)?.name ?? "somebody"));
  }
  // Eyebite: "On each of its turns, the Frightened target must take the Dash action and move away from you". And Fear:
  // "takes the Dash action and moves away from you by the safest route on each of its turns unless there is nowhere to move".
  const panicked = mine("panicked");
  if (panicked) held(panicked, "Flee", `${panicked.who} is panicked, and can only run.`);

  // Confusion: "must roll 1d10 at the start of each of its turns to determine its behavior for that turn".
  const confused = mine("confused");
  if (confused) {
    const d = dieOf(personId, 10);
    const word = muddle(d);
    const wind = word === "Wander" ? dieOf(personId, 4) : 0;
    const says = muddleSays(confused.who, confused.source, d, wind);
    if (word) held(confused, word, says, wind ? { amount: wind } : {});
    else tells(world, storyId, says);
  }
}

/** The feet between two who fight on a map; nothing without one. */
function between(world: WorldDb, storyId: number, a: number, b: number): number | undefined {
  const board = boardNow(world, storyId);
  const from = board && standOf(board, a);
  const to = board && standOf(board, b);
  return from && to ? feetApart(from, to) : undefined;
}

/** Whether nothing of one of them is in the other's line of sight: something solid is between them on the map, or fog or the dark hides one from the other. */
export function outOfSight(world: WorldDb, storyId: number, from: number, to: number): boolean {
  const board = boardNow(world, storyId);
  const me = board && standOf(board, from);
  const them = board && standOf(board, to);
  return (!!me && !!them && coverOf(board.ground, me, them) === "total") || unseenNow(world, storyId, from, to) !== undefined;
}

/**
 * A turn is about to pass. Eyebite: "If the target moves to a space at least 60 feet away from you where it can't see you,
 * this effect ends." Fear: "If the creature ends its turn in a space where it doesn't have line of sight to you, the
 * creature makes a Wisdom saving throw."
 */
export function mindEnds(world: WorldDb, storyId: number, personId: number): void {
  for (const fear of lastingNow(world, storyId).filter((x) => x.personId === personId && x.tries?.when === "unseen"))
    if (upNow(world, storyId, personId) && outOfSight(world, storyId, personId, fear.by)) quietly(() => tryNow(world, storyId, fear, { writing: false }));
  for (const g of lastingNow(world, storyId).filter((x) => x.personId === personId && x.hides && outOfSight(world, storyId, personId, x.by)))
    tells(world, storyId, hidSays(g.who, world.getPerson(g.by)?.name ?? "whoever did it", g.source), { lifts: [{ personId, what: g.what, by: g.by, source: g.source }] });
  const g = lastingNow(world, storyId).find((x) => x.what === "panicked" && x.source === EYEBITE && x.personId === personId);
  if (!g || (between(world, storyId, personId, g.by) ?? 0) < EYE_FEET || !unseenNow(world, storyId, personId, g.by)) return;
  tells(world, storyId, `${g.who} is ${EYE_FEET} feet away and more, out of sight: ${g.source} has them no longer.`, { lifts: [{ personId, by: g.by, source: g.source }] });
}

/** Whether somebody who follows the suggestion to leave has got away: far enough on a map, or as far as they can go; without one, once they ran. */
export function awayNow(world: WorldDb, storyId: number, personId: number): boolean {
  const g = lastingNow(world, storyId).find((x) => x.what === "swayed" && x.personId === personId && x.word !== SUGGESTS[1]);
  if (!g) return false;
  const lines = linesNow(world, storyId);
  const ran = [...lines].reverse().find((l) => l.tell?.obeys?.personId === personId);
  if (!ran) return false;
  const far = between(world, storyId, personId, g.by);
  if (far === undefined) return ran.tell?.moved !== undefined;
  // They set out and there was nowhere farther to go: the edge of the map.
  return far >= EYE_FEET || (ran.tell?.moved !== undefined && (ran.tell.moved.path?.length ?? 0) === 0);
}

/** What every one of these asks first: who does it, that they are in the fight, and that they can act. */
export function doer(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }) {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  const target = world.getPerson(whole(r.targetId));
  if (!scene || !person || !target) throw new UserError("Say who does it, and to whom.", 404);
  const here = sceneIds(world, storyId);
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  for (const p of [person, target]) {
    if (!here.includes(p.id)) throw new UserError(`${p.name} is not in the scene.`);
    if (!fighters.some((f) => f.personId === p.id)) throw new UserError(`${p.name} is not in a fight. Outside one, tell it in the story.`, 409);
  }
  mustReach(world, storyId, person, target);
  const state = standingIn(world, storyId, person.id).standing.state;
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);
  return { r, scene, person, target, fighters };
}
const blank = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0 } as const;

/**
 * An order to somebody ruled, "no action required", or the Bonus Action that points everybody a Compulsion has one way:
 * `{ personId, targetId, does: "order", word, at? }`, `at` being whom somebody ruled is to go for.
 */
export function giveOrder(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { r, scene, person, target, fighters } = doer(world, storyId, raw, opts);
  const on = lastingNow(world, storyId);
  if (turnLeftNow(world, storyId, person.id)?.mine !== true) throw new UserError(`It is not ${person.name}'s turn.`, 409);
  const use = { personId: person.id, who: person.name, action: "order", name: "Order", spent: [], notes: [] };

  const way = driveWord(r.word);
  if (way) {
    const had = on.filter((g) => g.what === "charmed" && g.source === COMPULSION && g.by === person.id && g.tries?.when === "move");
    if (!had.some((g) => g.personId === target.id)) throw new UserError(`${person.name} has no ${COMPULSION} on ${target.name}.`, 409);
    beginRoll("grab", raw);
    const paid = pay(world, storyId, person, "bonus");
    const lifts: Lift[] = on.filter((g) => g.what === "driven" && g.by === person.id).map((g) => ({ personId: g.personId, what: "driven", by: g.by, source: g.source }));
    const gives: Given[] = had.map((g) => ({ what: "driven", personId: g.personId, who: g.who, by: g.by, source: g.source, until: "fight", cast: true, word: way, ...(g.spell !== undefined ? { spell: g.spell } : {}) }));
    const data: DiceRoll = { ...blank, use, ...paid, ...(lifts.length > 0 ? { lifts } : {}), gives };
    writeRoll(world, { storyId, sceneId: scene.id, text: driveSays(person.name, had.map((g) => g.who), way), data });
    return data;
  }

  const word = ruleOrder(r.word);
  if (!word) throw new UserError("Say what they are to do: fight, stay or leave.");
  const rules = on.find((g) => g.what === "ruled" && g.personId === target.id && g.by === person.id);
  if (!rules) throw new UserError(`${person.name} does not rule ${target.name}.`, 409);
  const at = r.at === undefined || r.at === null || word !== "fight" ? undefined : fighters.find((f) => f.personId === whole(r.at));
  if (r.at !== undefined && r.at !== null && word === "fight" && (!at || at.personId === target.id || at.personId === person.id)) throw new UserError(`Say whom ${target.name} is to go for: somebody else in the fight.`, 409);
  beginRoll("grab", raw);
  const paid = charge(world, storyId, person, () => ({ costs: [] }));
  const { foe: _foe, shaken: _shaken, ...rest } = rules;
  const given: Given = { ...rest, word, ...(at ? { foe: at.personId } : {}), passed: true };
  const data: DiceRoll = { ...blank, use, ...paid, gives: [given] };
  writeRoll(world, { storyId, sceneId: scene.id, text: orderSays(person.name, target.name, word, at?.name), data });
  return data;
}

/** "someone within 5 feet of it takes an action to shake it out of the spell's effect" (Sleep), and Eyebite's the same: `{ personId, targetId, does: "wake" }`. */
export function shakeAwake(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const { scene, person, target } = doer(world, storyId, raw, opts);
  const sleep = sleepOf(lastingNow(world, storyId), target.id);
  if (!sleep || person.id === target.id) throw new UserError(`${target.name} is in no sleep that shaking ends.`, 409);
  const far = mapAim(world, storyId, person.id, target, { span: "" }, "melee");
  if (far?.problem) throw new UserError(far.problem, 409);
  beginRoll("grab", raw);
  const paid = pay(world, storyId, person, "action");
  const data: DiceRoll = { ...blank, use: { personId: person.id, who: person.name, action: "wake", name: "Shake awake", spent: [], notes: [] }, ...paid, lifts: [{ personId: target.id, by: sleep.by, source: sleep.source, ...(sleep.shakes ? { what: sleep.what } : {}) }] };
  writeRoll(world, { storyId, sceneId: scene.id, text: shakeSays(person.name, target.name), data });
  return data;
}
