// Up in the air (src/shared/rulebook-aloft.ts, docs/rulebook.md R159): rising and coming down in a fight, and the fall
// of whoever the spell that kept them up leaves in the air.

import { mustReach } from "./wards.ts";
import { fallDice, fallSays, FLY, HEIGHT_ID, heightOf, HIGHEST, LEVITATE, LIFT_FEET, liftedAlready, liftedBy, liftSays, passesOver, wingsOf } from "../../shared/rulebook-aloft.ts";
import { standsIn } from "../../shared/rulebook-area.ts";
import { ATTACK_EFFECTS } from "../../shared/rulebook-attack.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { bookCondition } from "../../shared/rulebook-play.ts";
import { tellLine, type FightTell } from "../../shared/rulebook-tell.ts";
import { feetLeft, missing } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { boardNow, strikesFar } from "./board.ts";
import { apart, beginRoll, dieOf, writeRoll } from "./dice.ts";
import { fightNow, markTell } from "./fight.ts";
import { changeHitPoints, requireFull, sceneIds, standingIn } from "./full.ts";
import { countedConditions } from "./light.ts";
import { charge, lastingNow, linesNow, stanceNow } from "./stance.ts";
import { opening } from "./tell.ts";
import { vitalsNow } from "./used.ts";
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
  const wings = person.id === target.id && lifted?.personId !== person.id ? wingsOf(on, person.id) : undefined;
  if (!wings && lifted?.personId !== target.id) throw new UserError(person.id === target.id ? `${person.name} does not fly.` : `${person.name} does not have ${target.name} up in the air.`, 409);
  const was = heightOf(on, target.id);
  if (feet === was) throw new UserError(`${target.name} is ${was === 0 ? "on the ground" : `${was} feet up`} already.`, 409);
  const far = Math.abs(feet - was);
  if (!wings) {
    // spells/spell-descriptions/levitate: "You can change the target's altitude by up to 20 feet in either direction on your turn."
    if (far > LIFT_FEET) throw new UserError(`${LEVITATE} moves somebody up to ${LIFT_FEET} feet a turn.`, 409);
    if (liftedAlready(linesNow(world, storyId), person.id)) throw new UserError(`${person.name} has moved ${target.id === person.id ? "themself" : target.name} up or down this turn already.`, 409);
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
    const has = feetLeft(left, vitalsNow(world, storyId, person.id).speed);
    return has < far ? { problem: `${person.name} has ${has} feet left this turn, and that is ${far}.` } : { costs: [], feet: far };
  });

  // Whoever's reach they leave strikes right before they do, at somebody who goes of their own accord.
  let first: number | undefined;
  if (person.id === target.id) {
    const stance = stanceNow(world, storyId);
    const foes = fighters.filter((f) => f.side !== fighters.find((x) => x.personId === person.id)?.side && stance.near.get(person.id)?.has(f.personId) && !stance.numb.has(f.personId));
    const leaves = stance.slips.has(person.id)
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
      if (down || !lastingNow(world, storyId).some((g) => (wings ? g.what === "flies" : g.what === "aloft") && g.personId === person.id)) {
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
    ...(wings && feet >= 10 ? { after: [{ what: "falls" as const, personId: target.id, who: target.name, by: by.by, source: FLY, until: "fight" as const, amount: feet }] } : {}),
    ...(wings ? {} : { passed: true as const, ...(by.minutes !== undefined ? { minutes: by.minutes } : {}), ...(by.since !== undefined ? { since: by.since } : {}) }),
  };
  // What lies on the ground has them no longer.
  const lifts: Lift[] = feet > 0 ? standsIn(on, target.id).filter((g) => passesOver([aloft], g.source, target.id)).map((g) => ({ personId: target.id, by: g.by, source: g.source })) : [];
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
  return data;
}

/** What a fall deals. rules-glossary/rules-definitions/falling. */
export function settleFalls(world: WorldDb, storyId: number): void {
  const scene = world.currentScene(storyId);
  if (!scene) return;
  for (const g of lastingNow(world, storyId).filter((x) => x.what === "falls")) {
    const feet = g.amount ?? 0;
    if (standingIn(world, storyId, g.personId).standing.state === "dead") continue;
    apart(() => {
      const dice = Array.from({ length: fallDice(feet) }, () => dieOf(g.personId, 6));
      const amount = dice.reduce((a, b) => a + b, 0);
      // "When the creature lands, it has the Prone condition unless it avoids taking any damage from the fall."
      const hurt = !vitalsNow(world, storyId, g.personId).immune.includes("Bludgeoning");
      const prone: Given = { what: "prone", personId: g.personId, who: g.who, by: g.personId, source: "Falling", until: "fight" };
      const tell: FightTell = { who: "", you: "", says: fallSays(g.who, feet) };
      world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text: tellLine(tell), data: { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, tell, began: true, lifts: [{ personId: g.personId, what: "falls" }], ...(hurt ? { gives: [prone] } : {}) } satisfies DiceRoll });
      try {
        changeHitPoints(world, storyId, { personId: g.personId, action: "damage", amount, kind: "Bludgeoning" }, { writing: false, began: true, why: [`The fall: ${dice.length}d6, ${dice.join(" + ")}.`], from: "the fall" });
      } catch (err) {
        if (!(err instanceof UserError)) throw err;
      }
    });
  }
}
