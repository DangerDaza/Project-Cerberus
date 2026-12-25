// Playing by the rule book, the Full way: one attack.
//
// The app rolls the d20 and the damage, never the AI and never the browser.
// The attack goes into the story as one dice line. When it hits and does
// damage, that same line carries what happened to the target's Hit Points
// (`book`), so how they stand is still read back from the story and from
// nowhere else.

import {
  COVERS,
  PLAIN_ATTACK,
  attackLine,
  attacksOf,
  conditionsFor,
  damageTaken,
  howOf,
  planAttack,
  rollDamage,
  throwAttack,
  type AttackInput,
  type AttackRoll,
} from "../../shared/rulebook-attack.ts";
import { applyEvent, eventLine, standingOf, vitalsOf, type BookEvent, type Stood } from "../../shared/rulebook-full.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { bookEvents, fateOf, requireFull, sceneIds } from "./full.ts";
import { holdCheck } from "./hold.ts";
import { bookDice, countedConditions, sheetOf } from "./light.ts";
import { heldLine } from "../../shared/rulebook-spells.ts";

const id = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/**
 * Roll one attack by someone in the scene against someone else in it. The
 * result goes into the story as a dice line, belongs to the next reply, and
 * comes off with Undo like any other roll.
 */
export function attackWith(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const story = world.getStory(storyId);
  if (!story) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scene = world.currentScene(storyId);
  const attacker = world.getPerson(id(r.personId));
  const target = world.getPerson(id(r.targetId));
  if (!scene || !attacker || !target) throw new UserError("Say who attacks, and whom.", 404);
  const here = sceneIds(world, storyId);
  if (!here.includes(attacker.id)) throw new UserError(`${attacker.name} is not in the scene.`);
  if (!here.includes(target.id)) throw new UserError(`${target.name} is not in the scene.`);
  if (attacker.id === target.id) throw new UserError("Nobody attacks themselves. Deal that damage from \"Hit Points\".");

  const sheet = sheetOf(world, attacker.id);
  const wanted = typeof r.attack === "string" ? r.attack.trim().toLowerCase() : "";
  const attack = attacksOf(sheet).find((a) => a.name.toLowerCase() === wanted);
  if (!attack) throw new UserError(`${attacker.name} has no attack by that name. Their attacks are on their sheet, on the world's Rule book page.`);

  const events = bookEvents(world, storyId);
  const targetVitals = vitalsOf(sheetOf(world, target.id));
  const max = targetVitals.hpMax;
  const before = standingOf(events, target.id, max);
  const own = standingOf(events, attacker.id, vitalsOf(sheet).hpMax);
  if (own.state === "dead") throw new UserError(`${attacker.name} is dead, and attacks nobody.`, 409);
  if (before.state === "dead") throw new UserError(`${target.name} is dead already.`, 409);

  const cover = COVERS.find((c) => c.id === r.cover)?.id ?? "none";
  const how = howOf(attack, r.how === "ranged" ? "ranged" : "melee");
  const input: AttackInput = {
    ...PLAIN_ATTACK,
    how,
    // A blow by hand is struck from beside them unless the player says it reached farther; a shot is not.
    close: typeof r.close === "boolean" ? r.close : how === "melee",
    longRange: r.longRange === true,
    crowded: r.crowded === true,
    cover,
    advantage: r.advantage === true,
    disadvantage: r.disadvantage === true,
    fearOutOfSight: r.fearOutOfSight === true,
    onGrappler: r.onGrappler === true,
    knockOut: r.knockOut === true,
  };
  const names = (personId: number): string[] => countedConditions(world, storyId, personId).map((c) => c.name);
  const plan = planAttack(attack, conditionsFor(names(attacker.id), own), conditionsFor(names(target.id), before), targetVitals.ac, input, {
    features: sheet.features,
  });
  if (plan.cannot) throw new UserError(plan.cannot, 409);

  const thrown = throwAttack(plan, () => bookDice.d20());
  const rolled = thrown.hit ? rollDamage(attack.damage, thrown.crit, (sides) => bookDice.die(sides)) : [];
  const made: AttackRoll = {
    personId: attacker.id,
    who: attacker.name,
    targetId: target.id,
    target: target.name,
    name: attack.name,
    how: plan.how,
    mode: plan.mode,
    dice: thrown.dice,
    bonus: plan.bonus,
    penalty: plan.penalty,
    ac: plan.ac,
    hit: thrown.hit,
    crit: thrown.crit,
    because: [...plan.because, ...thrown.notes],
    damage: rolled,
    rider: thrown.hit ? attack.rider : "",
  };

  let event: BookEvent | undefined;
  let stood: Stood | undefined;
  if (thrown.hit && rolled.length > 0) {
    const { dealt, taken, because } = damageTaken(rolled, targetVitals);
    const kinds = new Set(rolled.map((d) => d.kind));
    event = {
      type: "damage",
      personId: target.id,
      who: target.name,
      amount: dealt,
      // Damage of more than one type has no one name; each type was taken through their defences by itself.
      kind: kinds.size === 1 ? rolled[0]!.kind : "",
      taken,
      crit: thrown.crit,
      knockOut: plan.knockOut,
      max,
      fate: fateOf(world, storyId, target.id),
      because,
    };
    stood = { before, after: applyEvent(before, event), max };
  }

  // Hurt while concentrating on a spell: a saving throw to keep it, in the same line.
  const held = event && stood ? holdCheck(world, storyId, target, event.type === "damage" ? event.taken : 0, stood.after) : undefined;
  const text = `${attackLine(made)}${event && stood ? ` ${eventLine(event, stood)}` : thrown.hit ? " It does no damage of its own." : ""}${held ? ` ${heldLine(held)}` : ""}`;
  const roll: DiceRoll = {
    label: "",
    sides: 20,
    rolled: thrown.used,
    bonus: plan.bonus - plan.penalty,
    total: thrown.total,
    attack: made,
    ...(event && stood ? { book: event, stood } : {}),
    ...(held ? { held } : {}),
  };
  world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dice", text, data: roll });
  return roll;
}
