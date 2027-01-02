// Cutting somebody out of a web, in a fight of a world played the Full way (src/shared/rulebook-web.ts, docs/rulebook.md R225).

import { PLAIN_ATTACK, attacksOf, conditionsFor, damageTaken, planAttack, rollDamage, type Attack } from "../../shared/rulebook-attack.ts";
import { hindersOf } from "../../shared/rulebook-armor.ts";
import { noAttack } from "../../shared/rulebook-familiar.ts";
import { handsWhy } from "../../shared/rulebook-grapple.ts";
import { fellFor } from "../../shared/rulebook-drops.ts";
import { heldBy } from "../../shared/rulebook-grapple.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import type { Sheet } from "../../shared/rulebook-play.ts";
import { attackCost } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { CUT_ID, cutPress, cutsBest, cutsFor, cutsNothing, notThis, noWeb, webOn, webWord, type WebOn } from "../../shared/rulebook-web.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { mapAim } from "./attack.ts";
import { beginRoll, dieOf, writeRoll } from "./dice.ts";
import { standingNow } from "./full.ts";
import { countedConditions, familiarLinks } from "./light.ts";
import { doer } from "./mind.ts";
import { sheetIn } from "./shape.ts";
import { charge, d4sNow, lastingNow, linesNow, turnLeftNow } from "./stance.ts";
import { attackFor, evenOut } from "./throw.ts";
import { wieldable, wieldingNow } from "./wield.ts";

type Person = { id: number; name: string };

/** How many limbs of somebody's were destroyed since their own turn last began: "a destroyed tentacle regrows at the start of the roper's next turn" (docs/rulebook.md R273). */
export function limbsCut(world: WorldDb, storyId: number, by: number): number {
  const lines = linesNow(world, storyId);
  const since = lines.findLastIndex((l) => l.fight?.type === "start" || (l.fight?.type === "turn" && l.fight.turn === by));
  return lines.slice(since + 1).filter((l) => l.use?.action === CUT_ID && (l.lifts ?? []).some((x) => x.what === "grappled" && x.by === by) && !(l.gives ?? []).some((g) => g.web)).length;
}

/** The attacks somebody could make at a web now: by hand, with what they can hold, and that harm it. */
export function cutters(world: WorldDb, storyId: number, person: Person, sheet: Sheet, web: WebOn["web"]): Attack[] {
  const on = lastingNow(world, storyId);
  return attacksOf(sheet).filter((a) => a.reach !== "ranged" && cutsFor(web, a.damage) > 0 && wieldable(world, person, sheet, a) && !handsWhy(sheet, on, person.id, a, "melee") && !fellFor(on, person.id, a));
}

/**
 * An attack at a web, planned: what hinders whoever makes it, such as being in it themselves. Nobody in it is struck at. A
 * limb is a part of whoever has hold of somebody, so being Grappled by them does not hinder a blow at it
 * (rules-glossary/rules-definitions/grappled-condition: "You have Disadvantage on attack rolls against any target other than
 * the grappler.").
 */
export function planCut(world: WorldDb, storyId: number, person: Person, sheet: Sheet, attack: Attack, held: WebOn) {
  const { web } = held;
  const wield = wieldingNow(world, person, sheet, attack, "melee");
  const own = conditionsFor(countedConditions(world, storyId, person.id).map((c) => c.name), standingNow(world, storyId, person.id));
  const plan = planAttack(attack, own, [], web.ac, { ...PLAIN_ATTACK, onGrappler: web.limb !== undefined && heldBy(lastingNow(world, storyId), person.id).every((g) => g.by === held.by) }, { features: sheet.features, untrained: hindersOf(sheet).untrained, ...(wield.heavy ? { heavy: wield.heavy } : {}) });
  evenOut(world, storyId, person.id, plan);
  return plan;
}

/**
 * Somebody strikes at the web that holds them, or a friend beside them: `{ personId, targetId, does: "cut", attack? }`,
 * `targetId` being themselves when left out, and the attack whichever of theirs harms it most.
 */
export function cutWeb(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  const asked = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const { scene, person, target } = doer(world, storyId, { ...asked, targetId: asked.targetId ?? asked.personId }, opts);
  const held = webOn(lastingNow(world, storyId), target.id);
  if (!held) throw new UserError(noWeb(target.name), 409);
  // spells/spell-descriptions/find-familiar: "A familiar can't attack". A companion makes the attacks it is told to, at somebody.
  if (familiarLinks(world).has(person.id)) throw new UserError(noAttack(person.name), 409);
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  if (holder) throw new UserError(`${person.name} does only what ${holder.name} can tell it to, and this is none of it.`, 409);
  const sheet = sheetIn(world, storyId, person.id);
  const named = typeof asked.attack === "string" ? asked.attack.trim().toLowerCase() : "";
  const able = cutters(world, storyId, person, sheet, held.web);
  const attack = named ? able.find((a) => a.name.toLowerCase() === named) : cutsBest(held.web, able);
  if (!attack) throw new UserError(named ? notThis(String(asked.attack).trim(), held.web) : cutsNothing(person.name, held.web), 409);
  const far = person.id === target.id ? undefined : mapAim(world, storyId, person.id, target, attack, "melee");
  if (far?.problem) throw new UserError(far.problem, 409);
  const plan = planCut(world, storyId, person, sheet, attack, held);
  if (plan.cannot) throw new UserError(plan.cannot, 409);
  beginRoll("grab", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => attackCost(left, mine, sheet, attack));
  const d4 = d4sNow(world, storyId, person.id, (sides) => dieOf(person.id, sides), { kind: "attack", target: target.id });
  plan.bonus += d4.plus;
  plan.because.push(...d4.because);
  const thrown = attackFor(world, storyId, person.id, plan);
  const rolled = thrown.hit ? rollDamage(attack.damage, thrown.crit, (sides) => dieOf(person.id, sides)) : [];
  const took = damageTaken(rolled, { resist: [], immune: [...held.web.immune] as never, vulnerable: [...held.web.vulnerable] as never });
  const left = held.web.hp - took.taken;
  const free = left <= 0;
  const { web, ...rest } = held;
  const again: Given[] = thrown.hit && !free && took.taken > 0 ? [{ ...rest, web: { ...web, hp: left } }] : [];
  // With a limb that is destroyed the whole grip goes, and what rode on it.
  const grip = (web.limb ? lastingNow(world, storyId).filter((g) => g.personId === target.id && g.by === held.by && g.source === held.source && (g === held || (free && g.escape !== undefined))) : [held]).map((g) => g.what);
  const gone = free || again.length > 0 ? grip.map((what) => ({ personId: target.id, what, by: held.by, source: held.source })) : [];
  const it = webWord(web);
  const own = person.id === target.id;
  const dice = `d20 rolled ${thrown.dice.join(" and ")}${plan.mode === "normal" ? "" : `, ${plan.mode === "advantage" ? "the higher" : "the lower"} counts`}, total ${thrown.total} against ${plan.ac}.`;
  const hurts = rolled.map((d) => `${d.total}${d.kind ? ` ${d.kind}` : ""}`).join(" and ");
  const came = !thrown.hit
    ? `Missed: ${it} holds.`
    : free
      ? `${thrown.crit ? "A critical hit" : "Hit"}: ${hurts} damage, and ${it} ${web.limb ? "comes apart" : "is cut away"}. ${target.name} is free of it.`
      : `${thrown.crit ? "A critical hit" : "Hit"}: ${hurts} damage${took.taken !== took.dealt ? `, ${took.taken} of it to ${it}` : ""}. ${it[0]!.toUpperCase()}${it.slice(1)} holds still, with ${left} Hit Point${left === 1 ? "" : "s"} left.`;
  const data: DiceRoll = {
    label: "",
    sides: 0,
    rolled: 0,
    bonus: 0,
    total: 0,
    use: { personId: person.id, who: person.name, action: CUT_ID, name: cutPress(web), spent: [], what: attack.name, notes: [...plan.because, ...thrown.notes, ...took.because] },
    ...paid,
    ...(again.length > 0 ? { gives: again } : {}),
    ...(gone.length > 0 ? { lifts: gone } : {}),
  };
  writeRoll(world, { storyId, sceneId: scene.id, text: `${person.name} strikes at ${it} ${own ? "that holds them" : `around ${target.name}`} with ${attack.name}: ${dice} ${came}`, data });
  return data;
}
