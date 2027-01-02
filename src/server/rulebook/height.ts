// Up in the air (src/shared/rulebook-aloft.ts, docs/rulebook.md R159, R236): rising and coming down in a fight, on
// wings of their own or a spell's, and the fall of whoever nothing keeps up any more.

import { mustReach } from "./wards.ts";
import { DIVE_DC, fallDice, fallSays, FLY, HEIGHT_ID, heightOf, HIGHEST, fallsNow, LEVITATE, LIFT_FEET, liftedAlready, liftedBy, liftSays, passesOver, splashSays, WINGS, wingsOf } from "../../shared/rulebook-aloft.ts";
import { standsIn } from "../../shared/rulebook-area.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import { clingsTo } from "../../shared/rulebook-clings.ts";
import { swallowedIn } from "../../shared/rulebook-swallow.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { standOf } from "../../shared/rulebook-board.ts";
import { useSaveLine, type UseSave } from "../../shared/rulebook-classes.ts";
import { ABILITY_NAME, bookCondition } from "../../shared/rulebook-play.ts";
import { depthOf } from "../../shared/rulebook-water.ts";
import { slowedBy, tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow, slipsBy, strikesFar } from "./board.ts";
import { apart, beginRoll, dieOf, writeRoll } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { changeHitPoints, requireFull, sceneIds, standingIn } from "./full.ts";
import { roll } from "./grapple.ts";
import { countedConditions } from "./light.ts";
import { keptOff } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { charge, lastingNow, linesNow, stanceNow, turnLeftNow } from "./stance.ts";
import { opening } from "./tell.ts";
import { vitalsNow } from "./used.ts";
import { metHigher, readiedNow, settleReady } from "./ready.ts";
import { settleAreas } from "./zones.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Somebody who flies rises or comes down, or the caster of a Levitate moves whoever floats:
 * `{ personId, targetId, does: "height", feet }`, `feet` being how high they are to be.
 */
export function toHeight(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  const target = world.getPerson(whole(r.targetId ?? r.personId));
  if (!scene || !person || !target) throw new UserError("Say who goes up or down.", 404);
  const here = sceneIds(world, storyId);
  for (const p of [person, target]) if (!here.includes(p.id)) throw new UserError(`${p.name} is not in the scene.`);
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  for (const p of [person, target]) if (!fighters.some((f) => f.personId === p.id)) throw new UserError(`${p.name} is not in a fight. Outside one, tell it in the story.`, 409);
  const feet = whole(r.feet);
  if (!(feet >= 0 && feet <= HIGHEST && feet % 5 === 0)) throw new UserError(`Say how high, in steps of 5 feet and at most ${HIGHEST}.`);

  const state = standingIn(world, storyId, person.id).standing.state;
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = countedConditions(world, storyId, person.id).map((c) => c.name).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);

  mustReach(world, storyId, person, target);
  const on = lastingNow(world, storyId);
  const lifted = liftedBy(on, person.id);
  // Their own wings, or what a spell gave them: whichever takes them farther (docs/rulebook.md R236).
  const flight = person.id === target.id && lifted?.personId !== person.id ? vitalsNow(world, storyId, person.id).fly : undefined;
  const wings = flight && !flight.spell ? ({ what: "flies", personId: person.id, who: person.name, by: person.id, source: WINGS, until: "fight" } satisfies Given) : flight && wingsOf(on, person.id);
  if (!wings && lifted?.personId !== target.id) throw new UserError(person.id === target.id ? `${person.name} does not fly.` : `${person.name} does not have ${target.name} up in the air.`, 409);
  if (wings && liesProne(world, storyId, person.id)) throw new UserError(`${person.name} lies Prone, and goes no higher or lower from there.`, 409);
  const was = heightOf(on, target.id);
  if (feet === was) throw new UserError(`${target.name} is ${was === 0 ? "on the ground" : `${was} feet up`} already.`, 409);
  const far = Math.abs(feet - was);
  if (!wings) {
    // spells/spell-descriptions/levitate: "You can change the target's altitude by up to 20 feet in either direction on your turn."
    if (far > LIFT_FEET) throw new UserError(`${LEVITATE} moves somebody up to ${LIFT_FEET} feet a turn.`, 409);
    if (liftedAlready(linesNow(world, storyId), person.id)) throw new UserError(`${person.name} has moved ${target.id === person.id ? "themself" : target.name} up or down this turn already.`, 409);
  }

  // Whoever was ready for what they did last does it before they are off (ready.ts).
  const ready = person.id === target.id && readiedNow(world, storyId).size > 0;
  if (ready) {
    settleReady(world, storyId);
    if (wings && (!flies(world, storyId, person.id) || standingIn(world, storyId, person.id).standing.state !== "up")) return linesNow(world, storyId).at(-1) as DiceRoll;
  }

  beginRoll("grab", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => {
    if (!mine) return { problem: `It is not ${person.name}'s turn.` };
    // "If you are the target, you can move up or down as part of your move. Otherwise, you can take a Magic action to move the target".
    if (!wings) {
      if (target.id === person.id) return { costs: [] };
      const problem = missing(left, mine, ["action"]);
      return problem ? { problem } : { costs: ["action"] };
    }
    const has = feetLeft(left, Math.max(0, (vitalsNow(world, storyId, person.id).fly?.feet ?? 0) - slowedBy(stanceNow(world, storyId), person.id)));
    return has < far ? { problem: `${person.name} has ${has} feet left this turn, and that is ${far}.` } : { costs: [], feet: far };
  });

  // Whoever's reach they leave strikes right before they do, at somebody who goes of their own accord.
  let first: number | undefined;
  if (person.id === target.id) {
    const stance = stanceNow(world, storyId);
    const foes = fighters.filter((f) => f.side !== fighters.find((x) => x.personId === person.id)?.side && stance.near.get(person.id)?.has(f.personId) && !stance.numb.has(f.personId));
    // "The owl doesn't provoke an Opportunity Attack when it flies out of an enemy's reach."
    const leaves = stance.slips.has(person.id) || slipsBy(world, storyId, person.id, wings !== undefined)
      ? []
      : foes.filter((f) => {
          const reach = strikesFar(world, storyId, f.personId);
          const theirs = heightOf(on, f.personId);
          return Math.abs(was - theirs) <= reach && Math.abs(feet - theirs) > reach;
        });
    for (const f of leaves) {
      const before = linesNow(world, storyId).length;
      const down = apart(() => opening(world, storyId, f.personId, person.id, person.name));
      if (linesNow(world, storyId).length > before) first ??= world.listMessages(storyId).at(-1)!.id;
      if (down || (wings ? !flies(world, storyId, person.id) : !lastingNow(world, storyId).some((g) => g.what === "aloft" && g.personId === person.id))) {
        if (first !== undefined) markTell(world, storyId, first, 1);
        return linesNow(world, storyId).at(-1) as DiceRoll;
      }
    }
  }

  const by = wings ?? lifted!;
  const aloft: Given = {
    what: "aloft",
    personId: target.id,
    who: target.name,
    by: by.by,
    source: by.source,
    until: "fight",
    amount: feet,
    cast: true,
    ...(by.spell !== undefined ? { spell: by.spell } : {}),
    // spells/spell-descriptions/fly: "When the spell ends, the target falls if it is still aloft".
    ...(wings && flight!.spell && feet >= 10 ? { after: [{ what: "falls" as const, personId: target.id, who: target.name, by: by.by, source: FLY, until: "fight" as const, amount: feet }] } : {}),
    ...(wings ? {} : { passed: true as const, ...(by.minutes !== undefined ? { minutes: by.minutes } : {}), ...(by.since !== undefined ? { since: by.since } : {}) }),
  };
  // What lies on the ground has them no longer.
  const lifts: Lift[] = feet > 0 ? overGround(on, aloft) : [];
  // With no map, whoever stood beside them stands beside them no more.
  const parted = !boardNow(world, storyId) && far > 5;
  const data: DiceRoll = {
    label: "",
    sides: 0,
    rolled: 0,
    bonus: 0,
    total: 0,
    use: { personId: person.id, who: person.name, action: HEIGHT_ID, name: feet > was ? "Rise" : "Come down", spent: [], notes: [] },
    ...paid,
    gives: [aloft],
    ...(lifts.length > 0 ? { lifts } : {}),
    ...(parted ? { away: [{ personId: target.id }] } : {}),
  };
  const row = writeRoll(world, { storyId, sceneId: scene.id, text: liftSays(person.name, target.name, was, feet), data });
  if (first !== undefined) markTell(world, storyId, first, world.listMessages(storyId).filter((m) => m.id >= first! && m.id <= row.id).length);
  settleAreas(world, storyId);
  if (ready) metHigher(world, storyId, person, was);
  return data;
}

/** Somebody as high as that on wings of their own. */
export const upOnWings = (who: { id: number; name: string }, feet: number): Given => ({ what: "aloft", personId: who.id, who: who.name, by: who.id, source: WINGS, until: "fight", amount: feet, cast: true });

/** What lies on the ground has whoever is as high as that no longer. */
export const overGround = (on: readonly Given[], aloft: Given): Lift[] => standsIn(on, aloft.personId).filter((g) => passesOver([aloft], g.source, aloft.personId)).map((g) => ({ personId: aloft.personId, by: g.by, source: g.source }));

/** Whether somebody could go up on wings as they are: not struck down, nor with a Speed of 0. */
export function flies(world: WorldDb, storyId: number, personId: number): boolean {
  return (vitalsNow(world, storyId, personId).fly?.feet ?? 0) > 0 && !liesProne(world, storyId, personId);
}

/** Whether somebody is Prone, whatever put them on the ground: a blow's mastery, a shove, a spell, or a condition somebody set. */
export const liesProne = (world: WorldDb, storyId: number, personId: number): boolean =>
  stanceNow(world, storyId).prone.has(personId) || countedConditions(world, storyId, personId).some((c) => bookCondition(c.name)?.key === "prone");

/**
 * Whoever is up on wings of their own and falls now: dead, without those wings, or unable to hover and Prone,
 * Incapacitated or with a Fly Speed of 0. rules-glossary/rules-definitions/flying. Whoever holds on to somebody is kept
 * up by that, and whoever has been swallowed is where the other one is.
 */
function fallersNow(world: WorldDb, storyId: number): Given[] {
  const on = lastingNow(world, storyId);
  return on.filter((g) => {
    if (g.what !== "aloft" || g.source !== WINGS || (g.amount ?? 0) <= 0 || clingsTo(on, g.personId) || swallowedIn(on, g.personId)) return false;
    const keys = countedConditions(world, storyId, g.personId).map((c) => bookCondition(c.name)?.key ?? "");
    const state = standingIn(world, storyId, g.personId).standing.state;
    return fallsNow(vitalsNow(world, storyId, g.personId).fly, {
      dead: state === "dead",
      prone: liesProne(world, storyId, g.personId),
      helpless: state !== "up" || keys.some((k) => ATTACK_EFFECTS[k]?.noAction),
    });
  });
}

/**
 * Whoever falls into deep water. rules-glossary/rules-definitions/falling-hazard: "A creature that falls into water or
 * another liquid can use its Reaction to make a DC 15 Strength (Athletics) or Dexterity (Acrobatics) check to hit the
 * surface head or feet first. On a successful check, any damage resulting from the fall is halved." There is nothing to
 * lose by it but the Reaction, so whoever has one left and can act does it (docs/rulebook.md R286).
 */
function dives(world: WorldDb, storyId: number, who: { id: number; name: string }): { check?: UseSave; paid?: Pick<DiceRoll, "spends"> } | null {
  const board = boardNow(world, storyId);
  const at = board && standOf(board, who.id);
  if (!board || !at || !depthOf(board.ground, at)) return null;
  const turn = turnLeftNow(world, storyId, who.id);
  const stuck = countedConditions(world, storyId, who.id).some((c) => ATTACK_EFFECTS[bookCondition(c.name)?.key ?? ""]?.noAction);
  if (!turn || stuck || standingIn(world, storyId, who.id).standing.state !== "up" || missing(turn.left, turn.mine, ["reaction"]) !== "") return {};
  return { paid: charge(world, storyId, who, () => ({ costs: ["reaction"] })), check: roll(world, storyId, who, "check", DIVE_DC, "falling", who.id) };
}

/** What a fall deals. rules-glossary/rules-definitions/falling. */
export function settleFalls(world: WorldDb, storyId: number): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  for (const g of [...fallersNow(world, storyId), ...lastingNow(world, storyId).filter((x) => x.what === "falls")]) {
    const feet = g.amount ?? 0;
    const dead = standingIn(world, storyId, g.personId).standing.state === "dead";
    // Whoever dies in the air, or is brought down from less than 10 feet, comes to the ground and takes nothing more.
    if (g.what === "aloft" && (dead || fallDice(feet) === 0)) {
      const tell: FightTell = { who: "", you: "", says: fallSays(g.who, feet) };
      world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, lifts: [{ personId: g.personId, what: "aloft", source: WINGS }] } satisfies DiceRoll });
      continue;
    }
    if (dead) continue;
    apart(() => {
      const dice = Array.from({ length: fallDice(feet) }, () => dieOf(g.personId, 6));
      const dive = dives(world, storyId, { id: g.personId, name: g.who });
      const all = dice.reduce((a, b) => a + b, 0);
      const amount = dive?.check?.success ? Math.floor(all / 2) : all;
      // "When the creature lands, it has the Prone condition unless it avoids taking any damage from the fall."
      const hurt = !vitalsNow(world, storyId, g.personId).immune.includes("Bludgeoning") && !keptOff(world, storyId, g.personId, "prone");
      const prone: Given = { what: "prone", personId: g.personId, who: g.who, by: g.personId, source: "Falling", until: "fight" };
      const tell: FightTell = { who: "", you: "", says: dive ? splashSays(g.who, feet, dive.check && { roll: useSaveLine(dive.check, ABILITY_NAME[dive.check.ability]), success: dive.check.success }) : fallSays(g.who, feet) };
      world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, ...dive?.paid, lifts: [{ personId: g.personId, what: g.what, ...(g.what === "aloft" ? { source: WINGS } : {}) }], ...(hurt ? { gives: [prone] } : {}) } satisfies DiceRoll });
      try {
        changeHitPoints(world, storyId, { personId: g.personId, action: "damage", amount, kind: "Bludgeoning" }, { writing: false, began: true, why: [`The fall: ${dice.length}d6, ${dice.join(" + ")}${amount === all ? "" : ", halved by the dive"}.`], from: "the fall" });
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
      }
    });
  }
}
