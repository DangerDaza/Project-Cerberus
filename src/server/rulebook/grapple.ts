// Grabbing, shoving, getting free and letting go, in a fight of a world played the Full way
// (src/shared/rulebook-grapple.ts, docs/rulebook.md R82). Each is one dice line, made of the same parts as a class
// feature's: whose saving throw it asked for, what it left on them, and what it cost. So Undo takes it back, a roll of
// it can be mended, and a Rage is kept up by it, with nothing more to do here.

import { SLIP_FEET, slipSays, unboundOf } from "../../shared/rulebook-wards.ts";
import { mustReach } from "./wards.ts";
import { clingsTo } from "../../shared/rulebook-clings.ts";
import { detaches } from "./clings.ts";
import { outSays, swallowedIn } from "../../shared/rulebook-swallow.ts";
import { climbsOut } from "./swallow.ts";
import { settleAreas } from "./zones.ts";
import { douse } from "./fire.ts";
import { cutWeb } from "./web.ts";
import { stanch } from "./wound.ts";
import { giveOrder, shakeAwake } from "./mind.ts";
import { sizeNow } from "../../shared/rulebook-mind.ts";
import { UNARMED, ATTACK_EFFECTS, attacksOf, conditionsFor, PLAIN_ATTACK, planAttack } from "../../shared/rulebook-attack.ts";
import { classStateOf, saveTotal, useSaveLine, type UseRoll, type UseSave } from "../../shared/rulebook-classes.ts";
import { noAttack } from "../../shared/rulebook-familiar.ts";
import { GRABS, GRAPPLE, grabDc, grabWhy, heldBy, holding } from "../../shared/rulebook-grapple.ts";
import type { Given, Lift } from "../../shared/rulebook-lasting.ts";
import { ABILITY_NAME, bookCondition, chanceOf, planCheckBest, type SkillId, type Sheet, type ToolId } from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import { commandsQuick } from "../../shared/rulebook-subplay.ts";
import type { Apart } from "../../shared/rulebook-tell.ts";
import { attackCost, feetLeft, type Spends } from "../../shared/rulebook-turn.ts";
import type { DiceRoll } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { leaveArea } from "./area.ts";
import { breakFree } from "./breakfree.ts";
import { helpOut } from "./help.ts";
import { toHeight } from "./height.ts";
import { hideOut } from "./hide.ts";
import { beginRoll, dieOf, noTape, writeRoll } from "./dice.ts";
import { fightNow } from "./fight.ts";
import { stuckBy } from "./forms.ts";
import { sticksSays } from "../../shared/rulebook-traits.ts";
import { bookEvents, requireFull, sceneIds, standingNow } from "./full.ts";
import { rollLean } from "./lean.ts";
import { searchOut } from "./search.ts";
import { readyUp } from "./ready.ts";
import { countedConditions, familiarLinks } from "./light.ts";
import { keptOff, keptOffWhy } from "./proof.ts";
import { sheetIn } from "./shape.ts";
import { charge, d4sNow, lastingNow, pay, stanceNow, turnLeftNow } from "./stance.ts";
import { checkFor, evenOut } from "./throw.ts";
import { mapAim } from "./attack.ts";
import { isOn, vitalsNow } from "./used.ts";

const whole = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) ? v : Number.NaN);

/** The sheet of someone as large as they are now: a Goliath in their Large Form is Large. */
export function sizedSheet(world: WorldDb, storyId: number, personId: number): Sheet {
  const sheet = sheetIn(world, storyId, personId);
  const own = isOn(world, storyId, personId, "large-form") ? { ...sheet, size: "large" as const } : sheet;
  // Enlarge/Reduce: "The target's size increases by one category", or "decreases by one category".
  const size = sizeNow(lastingNow(world, storyId), personId, own.size ?? "medium");
  return size === (own.size ?? "medium") ? own : { ...own, size };
}

/** The ways out of a grip or a shove, of which whoever rolls takes the one more likely to succeed: "it chooses which". */
const SAVES: readonly { ability: Ability; skill: SkillId | "" }[] = [{ ability: "str", skill: "" }, { ability: "dex", skill: "" }];
const CHECKS: readonly { ability: Ability; skill: SkillId | "" }[] = [{ ability: "str", skill: "athletics" }, { ability: "dex", skill: "acrobatics" }];

/** One way of rolling it: the ability, and the skill where it is a check with one. */
export interface RollWay {
  ability: Ability;
  skill: SkillId | "";
  /** The tool it is made with. */
  tool?: ToolId;
  /** The number it is against, where each way has its own (rulebook-bonds.ts). */
  dc?: number;
  /** It is made against a spell, which a Trait such as Magic Resistance asks about. */
  spell?: true;
}

/** The better of two rolls of someone's, and how likely it is to succeed. Nothing is thrown. */
export function bestWay(world: WorldDb, storyId: number, who: { id: number; name: string }, kind: "save" | "check", dc: number, against: string, by: number, only?: readonly RollWay[], worse: readonly string[] = []): RollWay & ReturnType<typeof planCheckBest> & { chance: number } {
  const sheet = sheetIn(world, storyId, who.id);
  const names = conditionsFor(countedConditions(world, storyId, who.id).map((c) => c.name), standingNow(world, storyId, who.id));
  // A Mimic's grip: "Ability checks made to escape this grapple have Disadvantage."
  const tight = kind === "check" && against === "grappled" ? heldBy(lastingNow(world, storyId), who.id).find((g) => g.by === by && g.tight) : undefined;
  const ways = (only ?? (kind === "save" ? SAVES : CHECKS)).map((w: RollWay) => {
    const goal = w.dc ?? dc;
    const at = { kind, ...w, against: [against] };
    const lean = rollLean(world, storyId, who.id, { ...at, by });
    if (tight) lean.worse.push(`${tight.source}: the grip is hard to get out of. Disadvantage.`);
    lean.worse.push(...worse);
    const best = planCheckBest(
      sheet,
      names,
      { ...at, ...(w.spell ? { againstSpell: true } : {}), raging: isOn(world, storyId, who.id, "rage"), large: isOn(world, storyId, who.id, "large-form"), lean, advantage: false, disadvantage: false, needsSight: false, needsHearing: false, fearOutOfSight: false },
      goal,
    );
    evenOut(world, storyId, who.id, best.plan);
    return { ...w, ...best, chance: chanceOf(best.plan, goal) };
  });
  return ways.reduce((a, b) => (b.chance > a.chance ? b : a));
}

/** The better of two rolls of someone's, thrown now. `only`: the rolls to choose among, where they are not a grip's own two. `worse`: what else makes it harder. */
export function roll(world: WorldDb, storyId: number, who: { id: number; name: string }, kind: "save" | "check", dc: number, against: string, by: number, only?: readonly RollWay[], worse: readonly string[] = []): UseSave {
  const best = bestWay(world, storyId, who, kind, dc, against, by, only, worse);
  const { plan, ability, skill } = best;
  const goal = best.dc ?? dc;
  if (!plan.fails && !plan.succeeds) {
    const d4 = d4sNow(world, storyId, who.id, (sides) => dieOf(who.id, sides), { kind });
    plan.extra += d4.plus;
    plan.because.push(...d4.because);
  }
  const thrown = checkFor(world, storyId, who.id, plan, goal, { kind, ability, skill });
  const made: UseSave = { targetId: who.id, target: who.name, ability, ...(skill ? { skill } : {}), dc: goal, dice: thrown.dice, mode: plan.mode, bonus: plan.modifier + plan.proficiency + plan.extra - plan.penalty, success: thrown.success, because: [...plan.because, ...thrown.notes] };
  // A die or a total that a feature counts as higher (Reliable Talent, Indomitable Might): the line says what it came to.
  return thrown.dice.length > 0 && thrown.total !== saveTotal(made) ? { ...made, total: thrown.total } : made;
}

/** Somebody grabs or shoves somebody in place of a blow, tries to get out of a grip, or lets go of whom they hold. */
export function grab(world: WorldDb, storyId: number, raw: unknown, opts: { writing: boolean }): DiceRoll {
  if (!world.getStory(storyId)) throw new UserError("That story doesn't exist in this world.", 404);
  requireFull(world);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Breaking what a spell holds someone with is asked for here too (breakfree.ts), so its line is made again as these are.
  if (r.does === "break") return breakFree(world, storyId, raw, opts);
  // So is walking out of a spell's area (area.ts): a move, with no die in it.
  if (r.does === "leave") return leaveArea(world, storyId, raw, opts);
  // And the Help action against an enemy (help.ts): an action, with no die in it.
  if (r.does === "help") return helpOut(world, storyId, raw, opts);
  // And the Hide action (hide.ts): an action and a Dexterity (Stealth) check, done to nobody.
  if (r.does === "hide") return hideOut(world, storyId, raw, opts);
  // And the Search action (search.ts): an action and a Wisdom (Perception) check, for whoever is hidden from them.
  if (r.does === "search") return searchOut(world, storyId, raw, opts);
  // And the Ready action (ready.ts): an action, with no die in it until what it waits for happens.
  if (r.does === "ready") return readyUp(world, storyId, raw, opts);
  // And going up or down in the air (height.ts): feet of movement, with no die in it.
  if (r.does === "order") return giveOrder(world, storyId, raw, opts);
  if (r.does === "wake") return shakeAwake(world, storyId, raw, opts);
  // And putting out a fire on somebody (fire.ts): an action, with no die in it.
  if (r.does === "douse") return douse(world, storyId, raw, opts);
  // And closing a wound that bleeds on (wound.ts): an action and a Wisdom (Medicine) check.
  if (r.does === "stanch") return stanch(world, storyId, raw, opts);
  // And an attack at the web that holds somebody (web.ts).
  if (r.does === "cut") return cutWeb(world, storyId, raw, opts);
  if (r.does === "height") return toHeight(world, storyId, raw, opts);
  const way = GRABS.find((g) => g.id === r.does);
  const scene = world.currentScene(storyId);
  const person = world.getPerson(whole(r.personId));
  const target = world.getPerson(whole(r.targetId));
  if (!scene || !way || !person || !target || person.id === target.id) throw new UserError("Say who does it, and to whom.", 404);
  const here = sceneIds(world, storyId);
  for (const p of [person, target]) if (!here.includes(p.id)) throw new UserError(`${p.name} is not in the scene.`);
  // Without turns there is nothing for a grip to last by, and nothing it would stand in place of.
  const fighters = fightNow(world, storyId)?.fighters ?? [];
  for (const p of [person, target]) if (!fighters.some((f) => f.personId === p.id)) throw new UserError(`${p.name} is not in a fight. Outside one, tell it in the story, and a check settles it.`, 409);

  const events = bookEvents(world, storyId);
  const stands = (id: number) => standingNow(world, storyId, id, events);
  const names = (id: number): string[] => countedConditions(world, storyId, id).map((c) => c.name);
  const on = lastingNow(world, storyId);
  const write = (text: string, use: Partial<UseRoll>, more: Partial<DiceRoll> = {}): DiceRoll => {
    const data: DiceRoll = { label: "", sides: 0, rolled: 0, bonus: 0, total: 0, use: { personId: person.id, who: person.name, action: way.id, name: way.name, spent: [], notes: [], ...use }, ...more };
    writeRoll(world, { storyId, sceneId: scene.id, text, data });
    return data;
  };

  if (way.id === "release") {
    // Something that clings lets go for 5 feet of its movement (clings.ts; docs/rulebook.md R222).
    const clung = clingsTo(on, person.id);
    if (clung && clung.personId === target.id) {
      noTape();
      return write(`${person.name} lets go of ${target.name}.`, {}, detaches(world, storyId, person, clung));
    }
    // And whoever was swallowed climbs out of what did it, once that is dead (swallow.ts; docs/rulebook.md R234).
    const into = swallowedIn(on, person.id);
    if (into?.by === target.id) {
      noTape();
      const line = write(outSays(person.name, target.name, "climbs"), {}, climbsOut(world, storyId, person, into));
      settleAreas(world, storyId);
      return line;
    }
    const grips = holding(on, person.id).filter((g) => g.personId === target.id);
    if (grips.length === 0) throw new UserError(`${person.name} is not holding ${target.name}.`, 409);
    noTape();
    // "The grappler can release the target at any time (no action required)", so it is asked of no turn.
    return write(`${person.name} lets go of ${target.name}.`, {}, { lifts: gripOff(on, target.id, person.id, grips[0]!.source) });
  }

  const state = stands(person.id).state;
  if (state !== "up") throw new UserError(`${person.name} is ${state === "dead" ? "dead" : "down, and can do nothing until they are on their feet again"}.`, 409);
  const stuck = names(person.id).find((n) => ATTACK_EFFECTS[bookCondition(n)?.key ?? ""]?.noAction);
  if (stuck) throw new UserError(`${stuck.trim()}: ${person.name} can take no action, Bonus Action or Reaction.`, 409);

  // A companion does only what it is told in its holder's turn: it takes hold of nobody, and one word of theirs has it pull free.
  const holder = turnLeftNow(world, storyId, person.id)?.holder;
  if (holder && way.id !== "escape") throw new UserError(`${person.name} does only what ${holder.name} can tell it to, and this is none of it.`, 409);

  if (way.id === "escape") {
    const grip = heldBy(on, person.id).find((g) => g.by === target.id);
    if (!grip) throw new UserError(`${target.name} is not holding ${person.name}.`, 409);
    // spells/spell-descriptions/freedom-of-movement: "the target can spend 5 feet of movement to automatically escape
    // from nonmagical restraints, such as manacles or a creature imposing the Grappled condition on it."
    if (unboundOf(on, person.id)) {
      noTape();
      return write(slipSays(person.name, target.name), {}, { lifts: gripOff(on, person.id, target.id, grip.source), ...slips(world, storyId, person) });
    }
    beginRoll("grab", raw);
    const paid = holder ? toldToFree(world, storyId, holder, person) : pay(world, storyId, person, "action");
    const check = roll(world, storyId, person, "check", grip.escape!, "grappled", target.id);
    return write(
      `${person.name} tries to get out of ${target.name}'s grip. ${useSaveLine(check, ABILITY_NAME[check.ability])} ${check.success ? `${person.name} is free.` : `${target.name} still holds on.`}`,
      { saves: [check] },
      { ...paid, ...(check.success ? { lifts: gripOff(on, person.id, target.id, grip.source) } : {}) },
    );
  }

  // spells/spell-descriptions/find-familiar: "A familiar can't attack". A hold or a shove is an Unarmed Strike, "a melee attack".
  if (familiarLinks(world).has(person.id)) throw new UserError(noAttack(person.name), 409);

  mustReach(world, storyId, person, target);
  // rules-glossary/rules-definitions/unarmed-strike: "grapple, or shove a target within 5 feet of you".
  const far = mapAim(world, storyId, person.id, target, { span: "" }, "melee");
  if (far?.problem) throw new UserError(far.problem, 409);
  const before = stands(target.id);
  if (before.state === "dead") throw new UserError(`${target.name} is dead already.`, 409);
  const sheet = sheetIn(world, storyId, person.id);
  const prone = names(target.id).some((n) => bookCondition(n)?.key === "prone") || stanceNow(world, storyId).prone.has(target.id);
  const why = grabWhy(way.id, sizedSheet(world, storyId, person.id), { sheet: sizedSheet(world, storyId, target.id), name: target.name, personId: target.id, prone }, on, person.id);
  if (why) throw new UserError(why, 409);
  const bare = attacksOf(sheet).find((a) => a.name.toLowerCase() === UNARMED.toLowerCase())!;
  // Whatever keeps them from an attack keeps them from this one.
  const cannot = planAttack(bare, conditionsFor(names(person.id), stands(person.id)), [], 10, PLAIN_ATTACK).cannot;
  if (cannot) throw new UserError(cannot, 409);
  beginRoll("grab", raw);
  const paid = charge(world, storyId, person, ({ left, mine }) => attackCost(left, mine, sheet, { ...bare, name: UNARMED }, target.id));
  const dc = grabDc(sheet);
  const said = {
    grapple: [`${person.name} grabs at ${target.name}.`, `${target.name} is held, and cannot move away.`, `${target.name} slips the grip.`],
    prone: [`${person.name} shoves at ${target.name}, to bring them down.`, `${target.name} goes to the ground.`, `${target.name} keeps their feet.`],
    push: [`${person.name} shoves at ${target.name}.`, `${target.name} is driven 5 feet back.`, `${target.name} stands firm.`],
  }[way.id];
  // rules-glossary/rules-definitions/immunity: "If you have Immunity to a damage type or a condition, it doesn't
  // affect you in any way." The Unarmed Strike is made and spent, and there is nothing for a saving throw to decide.
  const against = way.id === "grapple" ? "grappled" : way.id === "prone" ? "prone" : "";
  const off = against ? keptOff(world, storyId, target.id, against) : undefined;
  if (off) return write(`${said[0]} ${keptOffWhy(target.name, against, off)}`, {}, { ...paid });
  const save = roll(world, storyId, target, "save", dc, against, person.id);
  const gives: Given[] = [];
  const away: Apart[] = [];
  if (!save.success) {
    if (way.id === "grapple") gives.push({ what: "grappled", personId: target.id, who: target.name, by: person.id, source: GRAPPLE, until: "fight", bound: true, escape: dc });
    const stuck = way.id === "grapple" ? stuckBy(world, storyId, person, target) : undefined;
    if (stuck) gives.push(stuck);
    if (stuck) said[1] += ` ${sticksSays(person.name, target.name)}`;
    if (way.id === "prone") gives.push({ what: "prone", personId: target.id, who: target.name, by: person.id, source: way.name, until: "fight" });
    if (way.id === "push") away.push({ personId: target.id, feet: 5 });
  }
  return write(`${said[0]} ${useSaveLine(save, ABILITY_NAME[save.ability])} ${save.success ? said[2] : said[1]}`, { saves: [save] }, { ...paid, ...(gives.length > 0 ? { gives } : {}), ...(away.length > 0 ? { away } : {}) });
}

/** The 5 feet of movement that slipping out of a grip takes. A grip's Speed of 0 is no matter: it is what they slip. */
export const slips = (world: WorldDb, storyId: number, person: { id: number; name: string }): { spends?: Spends } =>
  charge(world, storyId, person, ({ left, mine }) => {
    if (!mine) return { problem: `It is not ${person.name}'s turn.` };
    const has = feetLeft(left, vitalsNow(world, storyId, person.id, undefined, true).speed);
    return has < SLIP_FEET ? { problem: `${person.name} has ${has} feet left this turn, and slipping free takes ${SLIP_FEET}.` } : { costs: [], feet: SLIP_FEET };
  });

/** What it takes to have a companion try to get free: its holder's Bonus Action, and its own action (docs/rulebook.md R79). */
export function toldToFree(world: WorldDb, storyId: number, holder: { id: number; name: string }, person: { id: number; name: string }): { spends?: Spends } {
  if (!commandsQuick(classStateOf(sheetIn(world, storyId, holder.id)))) throw new UserError(`${holder.name} has no word that tells it to.`, 409);
  if ((turnLeftNow(world, storyId, person.id)?.left.actions ?? 0) <= 0) throw new UserError(`${person.name} has done what it was told this turn.`, 409);
  return pay(world, storyId, holder, "bonus", { to: { personId: person.id } });
}

/** What ends with a grip: the hold itself, and whatever else was theirs "until the grapple ends". */
export const gripOff = (on: readonly Given[], personId: number, by: number, source: string): Lift[] => on.filter((g) => g.escape !== undefined && g.personId === personId && g.by === by && g.source === source).map((g) => ({ personId, what: g.what, by, source }));
