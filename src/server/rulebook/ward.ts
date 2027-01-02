// Playing by the rule book, the Full way: a ward on someone that turns attacks and spells from them.
//
// spells/spell-descriptions/sanctuary: "You ward a creature within range. Until the spell ends, any creature who targets
// the warded creature with an attack roll or a damaging spell must succeed on a Wisdom saving throw or either choose a
// new target or lose the attack or spell. This spell doesn't protect the warded creature from areas of effect. The spell
// ends if the warded creature makes an attack roll, casts a spell, or deals damage."
//
// The casting's line keeps the ward (src/shared/rulebook-spell-leaves.ts) and whoever is warded ends it by what they
// do, as someone hidden ends an Invisibility. The saving throw is rolled here, inside the line of the attack or the
// spell it is for, before anything else of it: one that succeeds is a reason on that line, and one that fails is the
// whole line. That line has cost what the attack or the spell costs, so it is lost as it stands; made next at somebody
// else, it is the same one and costs nothing more (src/shared/rulebook-turn.ts).

import type { WorldDb } from "../db/worlddb.ts";
import type { Given } from "../../shared/rulebook-lasting.ts";
import { planCheck, type CheckRoll } from "../../shared/rulebook-play.ts";
import type { Turned } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { dieOf } from "./dice.ts";
import { rollLean } from "./lean.ts";
import { checkLine, countedConditions } from "./light.ts";
import { sheetIn } from "./shape.ts";
import { d4sNow, lastingNow } from "./stance.ts";
import { checkFor, evenOut } from "./throw.ts";

/** The ward on someone now, if a line of the fight left one. */
export const wardOn = (world: WorldDb, storyId: number, personId: number): Given | undefined => lastingNow(world, storyId).find((g) => g.what === "warded" && g.personId === personId);

/**
 * "This spell doesn't protect the warded creature from areas of effect." The six shapes the book names
 * (rules-glossary/rules-definitions/area-of-effect: "Cone", "Cube", "Cylinder", "Emanation", "Line", "Sphere") are
 * written with a capital wherever a spell fills one; a wall, a square and a radius are an area in the spell's own words.
 * Disintegrate names a Cube only for the object it can destroy, and is aimed at one target.
 */
export const fillsArea = (name: string, text: string): boolean => name !== "Disintegrate" && /\b(?:Cone|Cube|Cylinder|Emanation|Line|Sphere)\b|\b(?:wall|square)\b|-foot radius\b/.test(text);

/** The saving throw as it came out, for the line it is part of. */
export interface WardThrown {
  check: CheckRoll;
  /** The d20 that counted, what was added to it, and the total. */
  rolled: number;
  bonus: number;
  total: number;
}

/**
 * Whoever aims at someone warded makes the Wisdom saving throw, with everything that leans on a saving throw of
 * theirs against a spell. It is thrown within the line being made, so one that fails can be mended like any other.
 */
export function wardSave(world: WorldDb, storyId: number, person: { id: number; name: string }, ward: Given): WardThrown {
  const dc = ward.amount ?? 0;
  const plan = planCheck(
    sheetIn(world, storyId, person.id),
    countedConditions(world, storyId, person.id).map((c) => c.name),
    { kind: "save", againstSpell: true, ability: "wis", skill: "", lean: rollLean(world, storyId, person.id, { kind: "save", ability: "wis", spell: true, by: ward.by, label: ward.source }), advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false },
  );
  // It is a saving throw: Bless adds its d4, and Bane takes one off.
  if (!plan.fails && !plan.succeeds) {
    const d4 = d4sNow(world, storyId, person.id, (sides) => dieOf(person.id, sides));
    plan.extra += d4.plus;
    plan.because.push(...d4.because);
  }
  evenOut(world, storyId, person.id, plan);
  const thrown = checkFor(world, storyId, person.id, plan, dc, { kind: "save", ability: "wis" });
  return {
    check: { personId: person.id, who: person.name, kind: "save", ability: "wis", skill: "", tool: "", dc, dice: thrown.dice, mode: plan.mode, modifier: plan.modifier, proficiency: plan.proficiency, penalty: plan.penalty, success: thrown.success, because: [...plan.because, ...thrown.notes], askId: null },
    rolled: thrown.used,
    bonus: plan.modifier + plan.proficiency + plan.extra - plan.penalty,
    total: thrown.total,
  };
}

/** A saving throw that succeeded, as a reason on the line of the attack or the spell that goes on. */
export const passedWhy = (source: string, t: WardThrown, target: string): string => `${source} on ${target}: a Wisdom saving throw of ${t.total} against ${t.check.dc} succeeds, and it goes on.`;

/** What a turning does, for the player's screen. */
export const turnedWhy = (t: Pick<Turned, "source" | "target" | "kind" | "name">): string =>
  `${t.source} turns ${t.kind === "attack" ? `the attack with ${t.name}` : t.name} from ${t.target}. Made at somebody else next, it is the same ${t.kind} and costs nothing more; otherwise it is lost.`;

/** The same for the story: what did not happen, with no word on how the game counts it. */
export const turnedSays = (t: Pick<Turned, "who" | "target" | "source">): string => `${t.source} keeps ${t.who} from striking at ${t.target}: nothing is done to ${t.target}.`;

/** The whole line of an attack that a ward turned: the saving throw that failed, and what it cost. */
export function turnedAttack(thrown: WardThrown, turned: Turned, paid: Pick<DiceRoll, "spends">): { roll: DiceRoll; text: string } {
  const roll: DiceRoll = {
    label: turned.source,
    sides: 20,
    rolled: thrown.rolled,
    bonus: thrown.bonus,
    total: thrown.total,
    check: { ...thrown.check, because: [...thrown.check.because, turnedWhy(turned)] },
    turned,
    ...paid,
  };
  return { roll, text: `${checkLine(roll)} ${turnedSays(turned)}` };
}
