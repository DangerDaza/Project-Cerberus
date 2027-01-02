// The d20 of an attack roll, a check or a saving throw, as it is thrown now: what is known of the die beforehand, a
// lowest number it counts as, and whether Advantage and Disadvantage reach it at all. Every roll of the rule book asks
// here, so that what a subclass of the world's own does to the next roll holds for all of them.

import { throwAttack, type AttackPlan, type AttackThrow } from "../../shared/rulebook-attack.ts";
import { ABILITY_NAME, checkName, throwCheck, type CheckPlan, type SkillId, type ToolId } from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import { ownFloor } from "../../shared/rulebook-subplay.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { d20Of, defying, diceSoFar, rollBegins, rollEnds } from "./dice.ts";
import { defies, type Spares } from "./legends.ts";
import { lastingNow } from "./stance.ts";
import { usesNow } from "./used.ts";

/** Takes Advantage and Disadvantage off a roll of somebody whose next one is to have neither. */
export function evenOut(world: WorldDb, storyId: number, personId: number, plan: { mode: string; because: string[] }): void {
  const even = lastingNow(world, storyId).find((g) => g.what === "evened" && g.personId === personId);
  if (!even || plan.mode === "normal") return;
  plan.because.push(`${even.source}: neither Advantage nor Disadvantage.`);
  plan.mode = "normal";
}

/** What throws someone's d20 now. Why it falls as it does goes with the roll's other reasons. */
export function d20For(world: WorldDb, storyId: number, personId: number, because: string[], attack = false): () => number {
  const told = lastingNow(world, storyId).find((g) => g.what === "foretold" && g.personId === personId);
  if (told) because.push(`${told.source}: the die is a ${told.amount}, as it was foretold.`);
  const uses = attack ? usesNow(world, storyId, personId) : null;
  const floor = uses ? ownFloor(uses.cls, uses.state.on) : undefined;
  if (floor) because.push(`${floor.name}: a ${floor.at - 1} or lower on the die counts as ${floor.at}.`);
  return () => Math.max(floor?.at ?? 1, told?.amount ?? d20Of(personId));
}

/** Which check or saving throw it is, for its name on the line's tape. */
export interface CheckNamed {
  kind: "check" | "save";
  ability: Ability;
  skill?: SkillId | "";
  tool?: ToolId | "";
  /** What a success keeps from them: so many Hit Points, or something else that matters. "none": nothing, as somebody who lets it happen makes no roll. */
  spares?: Spares;
}

/**
 * A check or a saving throw of someone's, thrown now. The line's tape keeps how it came out, and when the line is made
 * again to mend this very roll, what mends it is added here (src/shared/rulebook-mend.ts).
 */
export function checkFor(world: WorldDb, storyId: number, personId: number, plan: CheckPlan, dc: number, named: CheckNamed): ReturnType<typeof throwCheck> {
  const mend = rollBegins(personId);
  if (mend) {
    plan.extra += mend.plus;
    plan.because.push(mend.why);
  }
  // "the new roll has Advantage": with Disadvantage on the roll as well, the two cancel, however many of each there
  // are (playing-the-game/d20-tests/advantage-disadvantage/they-dont-stack).
  if (mend?.better && !plan.fails && !plan.succeeds) {
    if (plan.worse && plan.mode === "disadvantage") plan.because.push("Advantage and Disadvantage cancel: one die.");
    plan.mode = plan.worse ? "normal" : "advantage";
    // Whoever's next roll is to have neither has neither. The reason is said once.
    const said = plan.because.length;
    evenOut(world, storyId, personId, plan);
    if (plan.because.length > said && plan.because.indexOf(plan.because[said]!) < said) plan.because.pop();
  }
  const from = diceSoFar().length;
  const thrown = throwCheck(plan, dc, d20For(world, storyId, personId, plan.because));
  const what = named.kind === "save" ? `the ${ABILITY_NAME[named.ability]} saving throw` : `the ${checkName(named.ability, named.skill ?? "", named.tool ?? "")} check`;
  // What a dragon and the like can do about a saving throw it failed (docs/rulebook.md R251): mended by hand, or by the app at once.
  if (mend?.makes) thrown.success = true;
  const stands = !thrown.success && named.kind === "save" ? defies(world, storyId, personId, plan.against ?? [], named.spares) : undefined;
  if (stands) {
    thrown.success = true;
    plan.because.push(`${stands}: they succeed instead.`);
    defying(personId, stands, what);
  }
  rollEnds({ who: personId, kind: named.kind, what, ok: thrown.success, short: dc - thrown.total, ...(stands || named.spares === "none" ? { flat: true as const } : {}), ...(named.kind === "save" && plan.against && plan.against.length > 0 ? { against: plan.against } : {}) }, from);
  return thrown;
}

/** An attack roll of someone's, thrown now, in the same way. A 1 on the die misses whatever is added, and a 20 hits whatever is taken off. */
export function attackFor(world: WorldDb, storyId: number, personId: number, plan: AttackPlan): AttackThrow {
  const mend = rollBegins(personId);
  if (mend) {
    plan.bonus += mend.plus;
    plan.because.push(mend.why);
  }
  const from = diceSoFar().length;
  const thrown = throwAttack(plan, d20For(world, storyId, personId, plan.because, true));
  rollEnds({ who: personId, kind: "attack", what: "the attack roll", ok: thrown.hit, short: plan.ac - thrown.total, ...(thrown.used === 1 || thrown.used === 20 ? { flat: true as const } : {}) }, from);
  return thrown;
}
