// The Ready action, in a fight of a world played the Full way (src/shared/rulebook-ready.ts, docs/rulebook.md R215).
//
// Readying is one dice line, asked for as one more thing done with the hands (grapple.ts), as the Hide and the Search
// actions are. A spell is cast with it, "as normal (expending any resources used to cast it)", and held with
// Concentration. What it waits for the app sees for itself: "right after the trigger finishes" is before the next thing
// anybody does, so every deed of a fight, and the passing of a turn, begins with asking whether somebody was ready for
// the one before it (`settleReady`). Only whoever comes into reach is met on their way: on a map at the very square
// (board.ts), and off one before the blow they walk up for (attack.ts).

import { reachFeet } from "../../shared/rulebook-area.ts";
import { ATTACK_EFFECTS, attacksOf, howOf, type Attack } from "../../shared/rulebook-attack.ts";
import { areaFeet, aimAt, castWhy, standOf, type Board } from "../../shared/rulebook-board.ts";
import { canAct } from "../../shared/rulebook-full.ts";
import { handsWhy } from "../../shared/rulebook-grapple.ts";
import { fellFor } from "../../shared/rulebook-drops.ts";
import { heldRule, isMark } from "../../shared/rulebook-held.ts";
import type { Square, Stand } from "../../shared/rulebook-map.ts";
import { letsPass } from "../../shared/rulebook-mind.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { READY, READY_ID, deedNow, readiedOf, readyFires, readyOn, readySays, readyWhen, type Readied, type ReadyOn, type ReadyView } from "../../shared/rulebook-ready.ts";
import { pickSlot, type CastingView, type SpellView } from "../../shared/rulebook-spells.ts";
import { missing } from "../../shared/rulebook-turn.ts";
import type { UseRoll } from "../../shared/rulebook-classes.ts";
import { spellArea } from "../../shared/rulebook-zone.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { gapOf, heightOf } from "../../shared/rulebook-aloft.ts";
import { attackWith } from "./attack.ts";
import { boardNow } from "./board.ts";
import { castSpell, castingView, reachFor } from "./cast.ts";
import { apart, beginRoll, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { requireFull, sceneIds, standingNow } from "./full.ts";
import { castingNow } from "./hold.ts";
import { spellNamed, spellText } from "./library.ts";
import { countedConditions } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { lastingNow, linesNow, pay, stanceNow, turnLeftNow } from "./stance.ts";
import { swimmerAt } from "./water.ts";
import { wieldable } from "./wield.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** What each fighter has readied now. */
export const readiedNow = (world: WorldDb, storyId: number): Map<number, Readied> => readiedOf(linesNow(world, storyId));

/** Whether somebody is on their feet and nothing keeps them from acting. */
export function able(world: WorldDb, storyId: number, personId: number): boolean {
  return canAct(standingNow(world, storyId, personId)) && !countedConditions(world, storyId, personId).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
}

/** Why somebody cannot take the Ready action, apart from whether their turn still holds an action. Empty when they can. */
export function cannotReady(world: WorldDb, storyId: number, person: { id: number; name: string }): string {
  const state = standingNow(world, storyId, person.id).state;
  if (state !== "up") return `${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`;
  if (!able(world, storyId, person.id)) return `${person.name} can take no action, Bonus Action or Reaction now.`;
  const turn = turnLeftNow(world, storyId, person.id);
  // A companion does only what it is told in its holder's turn, and what it can be told is under "Features".
  if (turn?.holder) return `${person.name} does only what ${turn.holder.name} can tell it to, and this is none of it.`;
  return turn && !turn.left.reaction ? `${person.name} has used their Reaction, and what is readied is done with one.` : "";
}

/**
 * Whether a spell of theirs can be readied. "To be readied, a spell must have a casting time of an action." And it is let
 * go of at whoever set it off, so it is one the app rolls for and aims at a creature, with nothing else to choose.
 */
function readied(s: SpellView): boolean {
  const entry = spellNamed(s.name);
  const e = s.effect;
  if (!entry || !e || e.when !== "cast" || e.heal || !(e.attack || e.save || e.damage.length > 0)) return false;
  if (!/^action\b/i.test(s.castingTime) || s.barred || s.bookOnly || s.lent || s.choice || s.dead || s.reacts) return false;
  return !spellArea(entry.name) && areaFeet(spellText(entry)) === 0 && !/^self/i.test(entry.range) && !isMark(entry.name) && !heldRule(entry.name);
}

/** What somebody could ready now, or undefined when nothing: for the fight's screen, and for whoever picks it in words. */
export function readyView(world: WorldDb, storyId: number, personId: number, castings: readonly CastingView[] = castingView(world, storyId)): ReadyView | undefined {
  const person = world.getPerson(personId);
  if (!person || cannotReady(world, storyId, person) !== "") return undefined;
  const sheet = sheetIn(world, storyId, personId);
  const on = lastingNow(world, storyId);
  const ways = (a: Attack): ("melee" | "ranged")[] => (a.reach === "either" ? ["melee", "ranged"] : [howOf(a, "melee")]);
  const attacks = attacksOf(sheet).flatMap((a) => (wieldable(world, person, sheet, a) && !fellFor(on, personId, a) ? ways(a).flatMap((how) => (handsWhy(sheet, on, personId, a, how) ? [] : [{ name: a.name, how }])) : []));
  const view = castings.find((c) => c.personId === personId);
  const state = castingNow(world, storyId, personId);
  const spells =
    !view || view.barred || !sheet.casting
      ? []
      : view.spells.filter(readied).flatMap((s) => {
          const free = (s.free ?? 0) > 0;
          if (s.how === "day") return s.left > 0 ? [{ name: s.name, level: s.asLevel || s.level, slots: [] }] : [];
          if (s.how !== "slot") return [{ name: s.name, level: s.asLevel || s.level, slots: [] }];
          const slots = Array.from({ length: 10 - s.level }, (_, i) => s.level + i).filter((level) => !("problem" in pickSlot(sheet.casting!, state, s.level, level)));
          return slots.length > 0 || free ? [{ name: s.name, level: s.level, slots, ...(free ? { free: true as const } : {}) }] : [];
        });
  return attacks.length + spells.length > 0 ? { personId, attacks, spells, holding: state.holding } : undefined;
}

/**
 * Somebody takes the Ready action: `{ personId, does: "ready", on, of?, attack, how? }` with one attack, or
 * `{ ..., spell, slot?, free? }` with a spell. `of`: the one enemy they wait for; left out, it is any of them.
 */
export function readyUp(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  if (!scene || !person) throw new UserError("Say who gets ready.", 404);
  if (!sceneIds(world, storyId).includes(person.id)) throw new UserError(`${person.name} is not in the scene.`);
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const me = fighters.find((f) => f.personId === person.id);
  if (!me) throw new UserError(`${person.name} is not in a fight. Outside one there are no turns to wait through: tell it in the story.`, 409);
  const why = cannotReady(world, storyId, person);
  if (why) throw new UserError(why, 409);

  const on = readyOn(r.on);
  if (!on) throw new UserError("Say what they wait for: that somebody comes within reach, moves, attacks or casts a spell.");
  const foe = r.of === undefined || r.of === null || r.of === 0 ? undefined : fighters.find((f) => f.personId === r.of && f.side !== me.side);
  if (foe === undefined && r.of) throw new UserError("Say which enemy in the fight they wait for, or leave it at any of them.");
  if (foe && standingNow(world, storyId, foe.personId).state === "dead") throw new UserError(`${foe.name} is dead already.`, 409);
  const of = foe ? { of: { personId: foe.personId, who: foe.name } } : {};
  const can = readyView(world, storyId, person.id);

  const named = (v: unknown): string => (typeof v === "string" ? v.trim().toLowerCase() : "");
  if (named(r.spell)) {
    const spell = can?.spells.find((s) => s.name.toLowerCase() === named(r.spell));
    if (!spell) throw new UserError(`${person.name} cannot ready that spell. It takes one they can cast now with an action, that is aimed at a creature and fills no area.`, 409);
    const free = r.free === true || spell.slots.length === 0;
    return castSpell(
      world,
      storyId,
      { personId: person.id, spell: spell.name, targets: [], plain: true, ...(typeof r.slot === "number" ? { slot: r.slot } : {}), ...(spell.free && free ? { free: true } : {}) },
      { writing: false, readies: (slot) => ({ personId: person.id, who: person.name, on, ...of, with: { kind: "spell", name: spell.name, slot } }) },
    );
  }
  const how = r.how === "ranged" ? "ranged" : "melee";
  const ways = can?.attacks.filter((a) => a.name.toLowerCase() === named(r.attack)) ?? [];
  const attack = ways.find((a) => a.how === how) ?? ways[0];
  if (!attack) throw new UserError(`Say which attack ${person.name} gets ready, of those they can make now.`, 409);
  const ready: Readied = { personId: person.id, who: person.name, on, ...of, with: { kind: "attack", ...attack } };
  beginRoll("grab", raw);
  // The action Haste gives is not for this: it is for "the Attack (one attack only), Dash, Disengage, Hide, or Utilize".
  const paid = pay(world, storyId, person, "action");
  const use: UseRoll = { personId: person.id, who: person.name, action: READY_ID, name: READY, what: READY, spent: [], notes: [] };
  const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use, readied: ready, ...paid };
  writeRoll(world, { storyId, sceneId: scene.id, text: readySays(ready), data });
  return data;
}

// ---- what it waited for has happened ------------------------------------------------------------------

/**
 * Somebody does what they had ready, at whoever set it off. False when they cannot after all: the trigger is ignored
 * then, and what they have ready waits on.
 */
function fire(world: WorldDb, storyId: number, ready: Readied, at: { id: number; name: string }, on: ReadyOn): boolean {
  const turn = turnLeftNow(world, storyId, ready.personId);
  if (!turn || missing(turn.left, false, ["reaction"]) || !able(world, storyId, ready.personId)) return false;
  if (standingNow(world, storyId, at.id).state !== "up") return false;
  // "First, you decide what perceivable circumstance will trigger your Reaction." Nobody knows what somebody hidden does.
  const stance = stanceNow(world, storyId);
  if (stance.hidden.has(at.id)) return false;
  const fight = fightNow(world, storyId);
  if (letsPass(lastingNow(world, storyId), ready.personId, at.id, (id) => fight?.fighters.find((f) => f.personId === id)?.side)) return false;
  const w = ready.with;
  // With no map, a blow by hand reaches whoever is beside them, and nobody is walked up to with a Reaction.
  if (w.kind === "attack" && w.how === "melee" && on !== "near" && !boardNow(world, storyId) && !stance.near.get(ready.personId)?.has(at.id)) return false;
  const tries = (doIt: () => void): boolean => {
    try {
      // It is a line of its own, whatever is being done meanwhile.
      apart(doIt);
      return true;
    } catch (err) {
      if (!(err instanceof UserError)) throw err;
      return false;
    }
  };
  if (w.kind === "spell") {
    return tries(() => void castSpell(world, storyId, { personId: ready.personId, spell: w.name, targets: [at.id] }, { writing: false, releases: { slot: w.slot, why: readyWhen(at.name, ready.on, w) } }));
  }
  return tries(() => void attackWith(world, storyId, { personId: ready.personId, targetId: at.id, attack: w.name, how: w.how }, { writing: false, chance: readyFires(ready, at.name), readied: true }));
}

/** Everybody against somebody who waits for them to do one of these things. */
function waiting(world: WorldDb, storyId: number, by: number, does: readonly ReadyOn[]): Readied[] {
  const on = readiedNow(world, storyId);
  if (on.size === 0) return [];
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  const sideOf = (id: number) => fighters.find((f) => f.personId === id)?.side;
  // In the order the fight has them, so that the same things happen the same way each time.
  return fighters.flatMap((f) => {
    const r = on.get(f.personId);
    return r && f.side !== sideOf(by) && sideOf(by) !== undefined && does.includes(r.on) && (r.of === undefined || r.of.personId === by) ? [r] : [];
  });
}

/** Whoever was ready for the last thing somebody did does it now: "right after the trigger finishes". */
export function settleReady(world: WorldDb, storyId: number): void {
  const deed = deedNow(linesNow(world, storyId));
  if (!deed) return;
  const at = world.getPerson(deed.by);
  if (!at) return;
  for (const r of waiting(world, storyId, at.id, deed.does)) {
    if (r.on === "near" && !deed.near.includes(r.personId)) continue;
    fire(world, storyId, r, at, r.on);
  }
}

/**
 * With no map, somebody comes at somebody else by hand from out of reach: whoever they come at was waiting for that
 * strikes first. True when whoever came is down for it.
 */
export function metComing(world: WorldDb, storyId: number, by: { id: number; name: string }, at: number): boolean {
  if (boardNow(world, storyId) || stanceNow(world, storyId).near.get(by.id)?.has(at)) return false;
  for (const r of waiting(world, storyId, by.id, ["near"])) if (r.personId === at) fire(world, storyId, r, by, "near");
  return !able(world, storyId, by.id);
}

/**
 * On a map: who waits for somebody to come within reach, and after how many squares of this way they have. They were out
 * of it on the square before.
 */
export function metOn(world: WorldDb, storyId: number, board: Board, by: { id: number; name: string }, path: readonly Square[]): { step: number; ready: Readied }[] {
  const start = standOf(board, by.id);
  if (!start) return [];
  return waiting(world, storyId, by.id, ["near"]).flatMap((ready) => {
    const reached = reachOn(world, storyId, board, ready, by, gapOf(lastingNow(world, storyId), ready.personId, by.id));
    if (!reached) return [];
    let was = reached(start);
    for (const [i, square] of path.entries()) {
      const is = reached({ ...start, ...square });
      if (is && !was) return [{ step: i + 1, ready }];
      was = is;
    }
    return [];
  });
}

/** On a map: whether what somebody has ready gets at another from where they are, so many feet higher or lower. Undefined when it is nothing of theirs any more. */
function reachOn(world: WorldDb, storyId: number, board: Board, ready: Readied, by: { id: number; name: string }, gap: number): ((to: Stand) => boolean) | undefined {
  const from = standOf(board, ready.personId);
  const w = ready.with;
  const sheet = sheetIn(world, storyId, ready.personId);
  const attack = w.kind === "attack" ? attacksOf(sheet).find((a) => a.name === w.name) : undefined;
  const entry = w.kind === "spell" ? spellNamed(w.name) : undefined;
  if (!from || !(attack || entry)) return undefined;
  return (to) =>
    attack
      ? aimAt(board.ground, swimmerAt(world, storyId, from), to, attack, w.kind === "attack" ? w.how : "melee", board.stands, { target: by.name }, gap).problem === ""
      : castWhy(board.ground, from, to, reachFor(sheet, entry!), 0, by.name, gap) === "";
}

/**
 * Somebody who flies has come down, or gone up, and is where they were but for that (height.ts; docs/rulebook.md R236):
 * whoever waited for them to move has seen it, and whoever waited for them to come within reach strikes if they did.
 * `was`: how high they were before. With no map, somebody by hand gets at whoever is beside them, no higher than they reach.
 */
export function metHigher(world: WorldDb, storyId: number, by: { id: number; name: string }, was: number): void {
  for (const r of waiting(world, storyId, by.id, ["near", "moves"])) {
    if (r.on === "near") {
      const on = lastingNow(world, storyId);
      const board = boardNow(world, storyId);
      const at = board && standOf(board, by.id);
      const own = heightOf(on, r.personId);
      const gets = (high: number): boolean => {
        const gap = Math.abs(high - own);
        if (board && at) return reachOn(world, storyId, board, r, by, gap)?.(at) === true;
        const attack = r.with.kind === "attack" && r.with.how === "melee" ? attacksOf(sheetIn(world, storyId, r.personId)).find((a) => a.name === r.with.name) : undefined;
        return !attack || (stanceNow(world, storyId).near.get(r.personId)?.has(by.id) === true && gap <= reachFeet(attack.span));
      };
      if (!gets(heightOf(on, by.id)) || gets(was)) continue;
    }
    fire(world, storyId, r, by, r.on);
  }
}

/** Somebody on their way comes within reach of whoever waited for it. True when they can go no farther. */
export function meets(world: WorldDb, storyId: number, ready: Readied, by: { id: number; name: string }): boolean {
  if (readiedNow(world, storyId).get(ready.personId)) fire(world, storyId, ready, by, "near");
  return !able(world, storyId, by.id);
}
